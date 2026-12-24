'use client';

import { useState } from 'react';
import { coachingContext } from './coaching-context';
import { trainingEvidence } from '@/lib/engine/trainer2/workout-review';
import { Exchange } from './WorkoutReviewExchange';
import { ProgramRequest } from './ProgramExchange';

type Session = { id: string; planId: string; week: string; date: string };
type Plan = { id: string; name: string; sessions?: Session[] };

export function HistoryExchange({ accountId, plans }: { accountId: string; plans: Plan[] }) {
  const [choice, setChoice] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [data, setData] = useState<Awaited<ReturnType<typeof trainingEvidence>>>();
  const all = plans.flatMap(p => p.sessions ?? []).sort((a,b) => a.date.localeCompare(b.date));
  if (!all.length) return null;
  const choices = [{ label: 'Training history across programs · latest 20 workouts', sessions: all.slice(-20) }];
  for (const plan of plans) {
    if (!plan.sessions?.length) continue;
    const sessions = plan.sessions.slice(0, 20).reverse();
    const label = plan.name + ' · ' + sessions[0].date.slice(0,10);
    choices.push({ label: 'Block review (up to 20) · ' + label, sessions });
    for (const week of new Set(sessions.map(s => s.week))) {
      choices.push({ label: 'Weekly review · ' + label + ' · ' + week, sessions: sessions.filter(s => s.week === week) });
    }
  }
  const selected = choices[choice];
  async function prepare() {
    setBusy(true);
    setError('');
    setData(undefined);
    try {
      setData(await coachingContext(accountId, selected.label, choice === 0 ? 'latest' : selected.sessions.map(s => s.id)));
    } catch { setError('Could not verify every workout. Reload and try again.'); }
    finally { setBusy(false); }
  }
  return <details className="my-4 rounded-xl border p-4">
    <summary className="cursor-pointer py-3 font-semibold">Review training with ChatGPT or Codex</summary>
    <select aria-label="Training review scope" className="w-full py-3" value={choice} disabled={busy}
      onChange={e => { setChoice(Number(e.target.value)); setData(undefined); setError(''); }}>
      {choices.map((c, i) => <option key={i} value={i}>{c.label} ({c.sessions.length})</option>)}
    </select>
    <button className="min-h-11 underline" disabled={busy} onClick={prepare}>{busy ? 'Checking workouts…' : 'Prepare finished workouts'}</button>
    <p role="status">{error}</p>
    {data && <>
      <p>Includes dates, program and exercise names, equipment setup labels, targets and performance. Includes schedules for represented programs, substitutions and device reflections. Only selected sessions include set results.</p>
      <Exchange key={data.context} evidence={data} accountId={accountId} refresh={() => coachingContext(accountId, selected.label, choice === 0 ? 'latest' : selected.sessions.map(s => s.id))} />
      <ProgramRequest accountId={accountId} sessions={choice === 0 ? undefined : selected.sessions} evidence={data} />
    </>}
  </details>;
}
