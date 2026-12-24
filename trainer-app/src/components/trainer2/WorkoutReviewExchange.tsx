'use client';

import { useState } from 'react';
import { validateExecutionRead, type ExecutionRead } from '@/lib/trainer2-contracts/execution';
import { type Evidence, parseReview, reviewRequest, workoutEvidence } from '@/lib/engine/trainer2/workout-review';

export function WorkoutReviewExchange({ execution }: { execution: ExecutionRead }) {
  const [open, setOpen] = useState(false);
  return <details onToggle={e => setOpen(e.currentTarget.open)} className="my-4">
    <summary className="cursor-pointer py-3 font-semibold">Review with ChatGPT or Codex</summary>
    {open && <Exchange key={execution.executionId} accountId={execution.initial.accountId} evidence={workoutEvidence(execution)} refresh={async () => {
      const response = await fetch('/api/trainer2/executions/' + execution.executionId + '?view=results', { cache: 'no-store' });
      if (!response.ok) throw new Error();
      return workoutEvidence(await validateExecutionRead(await response.json(), execution.initial.accountId, execution.executionId));
    }} />}
  </details>;
}

export function Exchange({ accountId, evidence, refresh }: { accountId: string; evidence: Evidence; refresh?: () => Promise<Evidence> }) {
  const key = 'trainer2-review:' + accountId + ':' + evidence.context;
  const [input, setInput] = useState('');
  const [message, setMessage] = useState('');
  const [review, setReview] = useState(() => {
    try { return parseReview(evidence, localStorage.getItem(key) ?? ''); }
    catch { return null; }
  });
  async function copy() {
    const request = reviewRequest(evidence);
    try {
      await navigator.clipboard.writeText(request);
      setMessage('Copied. Paste the request into ChatGPT or Codex.');
    } catch {
      const url = URL.createObjectURL(new Blob([request], { type: 'text/plain' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'workout-review.txt';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setMessage('Clipboard unavailable. Attach the downloaded request instead.');
    }
  }
  async function importReview() {
    let parsed;
    try { parsed = parseReview(evidence, input);
      if (refresh && (await refresh()).context !== evidence.context) throw new Error(); }
    catch { setMessage('Check the JSON, set IDs and workout version. Copy a new request if you corrected a set.'); return; }
    setReview(parsed);
    try {
      localStorage.setItem(key, JSON.stringify(parsed));
      setMessage('Review saved on this device. Your training plan is unchanged.');
    } catch { setMessage('Review available here only. Keep a copy before leaving.'); }
  }
  return <div className="space-y-3 break-words">
    <p>Review snapshot · includes exercise names, equipment setup labels, targets, set results and workout references. Share only with a service you trust.</p>
    <button type="button" className="min-h-11 underline" onClick={copy}>{'scope' in evidence ? 'Copy training review request' : 'Copy workout review request'}</button>
    <label className="block">Paste the JSON response from ChatGPT or Codex
      <textarea className="block w-full rounded border p-2" rows={4} maxLength={120000}
        value={input} onChange={event => { setInput(event.target.value); setMessage(''); }} />
    </label>
    <button className="min-h-11 underline" type="button" disabled={!input.trim()} onClick={importReview}>Save review on this device</button>
    <p role="status">{message}</p>
    {review?.context === evidence.context && review.findings.map((finding, index) =>
      <article key={index} className="space-y-2 border-t py-3">
        <h3 className="font-semibold">AI observation · advisory and unverified</h3><p>{finding.observation}</p>
        <p><strong>Interpretation</strong> {finding.interpretation}</p>
        <p><strong>Uncertainty</strong> {finding.uncertainty}</p>
        <p><strong>Suggestion</strong> {finding.recommendation}</p>
        <p>Sources · {evidence.positions.flatMap((p, i) => p.sets.flatMap((s, j) =>
          finding.setIds.includes(s.id) ? [('session' in p ? 'Session ' + p.session + ' · ' : (i + 1) + '. ') + p.exercise + ' set ' + (j + 1)] : [])).join(', ')}</p>
      </article>)}
  </div>;
}
