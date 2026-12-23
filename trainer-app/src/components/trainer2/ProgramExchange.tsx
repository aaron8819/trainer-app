'use client';

import { z } from 'zod';
import { validateExecutionRead } from '@/lib/trainer2-contracts/execution';
import { trainingEvidence } from '@/lib/engine/trainer2/workout-review';
import { useState } from 'react';
import { importProgram, programRequest } from '@/lib/engine/trainer2/program-exchange';

const binding = z.strictObject({
  id: z.uuid(), history: z.strictObject({
    scope: z.string(), context: z.string(), ids: z.array(z.uuid()).min(1),
  }).nullable(),
});
const proposalKey = (accountId: string) => 'trainer2-program-request:' + accountId;

export function ProgramRequest({ accountId, evidence, sessions }: {
  accountId: string; evidence?: Awaited<ReturnType<typeof trainingEvidence>>; sessions?: { id: string }[];
}) {
  const [brief, setBrief] = useState('');
  const [text, setText] = useState('');
  const [message, setMessage] = useState('');
  return <div className="space-y-2 py-4">
    <h3 className="font-semibold">Design my next five-week block</h3>
    <label>Goals, available equipment, time and constraints
      <textarea className="block w-full rounded border p-2" maxLength={4000} value={brief}
        onChange={e => { setBrief(e.target.value); setText(''); setMessage(''); }} />
    </label>
    <p>Four sessions each week. {evidence ? 'Includes the selected training history.' : 'For a history-based request, select workouts in Previous programs.'}</p>
    <button type="button" className="min-h-11 underline" disabled={!brief.trim()} onClick={async () => {
      const id = crypto.randomUUID();
      try {
        const history = evidence ? { scope: evidence.scope, context: evidence.context, ids: sessions?.map(s => s.id) } : null;
        localStorage.setItem(proposalKey(accountId), JSON.stringify(binding.parse({ id, history })));
      } catch { setMessage('Browser storage is required to verify the response later.'); return; }
      const request = programRequest(brief.trim(), id, evidence);
      try { await navigator.clipboard.writeText(request); setMessage('Paste into ChatGPT or Codex. Bring the JSON response to Create plan.'); }
      catch { setText(request); }
    }}>Copy personalized program request</button>
    {text && <textarea aria-label="Program request" className="w-full" readOnly value={text} />}
    <p role="status">{message}</p>
  </div>;
}

export function ProgramExchange({ accountId, onDraft }: { accountId: string; onDraft: (doc: ReturnType<typeof importProgram>) => void }) {
  const [input, setInput] = useState('');
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState('');
  return <details className="my-4 rounded-xl border p-4">
    <summary className="cursor-pointer py-3 font-semibold">Create with ChatGPT or Codex</summary>
    <ProgramRequest accountId={accountId} />
    <p>Import the latest request from this account on this device. A new request replaces the previous one.</p>
    <label>Paste program JSON
      <textarea disabled={checking} className="block w-full rounded border p-2" maxLength={60000} value={input}
        onChange={e => { setInput(e.target.value); setError(''); }} />
    </label>
    <button className="min-h-11 underline" disabled={checking || !input.trim()} onClick={async () => {
      setChecking(true);
      try {
        const key = proposalKey(accountId);
        const raw = localStorage.getItem(key);
        const { id, history } = binding.parse(JSON.parse(raw ?? 'null'));
        const draft = importProgram(input, id);
        if (history) {
          const rows = [];
          for (const executionId of history.ids) {
            const response = await fetch('/api/trainer2/executions/' + executionId + '?view=results', { cache: 'no-store' });
            if (!response.ok) throw new Error();
            rows.push(await validateExecutionRead(await response.json(), accountId, executionId));
          }
          if ((await trainingEvidence(history.scope, rows)).context !== history.context) throw new Error();
        }
        if (localStorage.getItem(key) !== raw) throw new Error();
        localStorage.removeItem(key);
        onDraft(draft);
      }
      catch { setError('Verify the latest request and unchanged training evidence. Check the four workouts, catalog IDs, duplicate exercises, sets and rep ranges. Use the request above for the required format.'); }
      finally { setChecking(false); }
    }}>{checking ? 'Checking proposal…' : 'Open as unsaved draft'}</button>
    {error && <p role="alert">{error}</p>}
  </details>;
}
