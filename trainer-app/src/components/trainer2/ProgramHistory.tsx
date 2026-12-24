'use client';

import { useState } from 'react';
import type { readTrainingEvidence } from '@/lib/api/trainer2/training-evidence';

type Snapshot = Awaited<ReturnType<typeof readTrainingEvidence>>;
type Day = Snapshot['programs'][number]['schedule'][number];

function describe(positions: Day['original']) {
  return positions.map(p => {
    const sets = p.targets.filter(t => t.classification === 'working');
    return p.exercise.name + ' · ' + sets.length + ' working sets · ' +
      [...new Set(sets.map(t => t.reps.min + '–' + t.reps.max + ' reps, ' + (t.restSeconds ?? 'unspecified') + ' s rest'))].join(', ');
  }).join(' / ');
}

export function ProgramHistory({ accountId, planId }: { accountId: string; planId: string }) {
  const [schedule, setSchedule] = useState<Day[]>();
  const [message, setMessage] = useState('');
  return <details onToggle={async event => {
    if (!event.currentTarget.open || schedule) return;
    setMessage('Loading program history…');
    try {
      const response = await fetch('/api/trainer2/evidence?plan=' + encodeURIComponent(planId), { cache: 'no-store' });
      if (!response.ok) throw new Error();
      const data: Snapshot = await response.json();
      const plan = data.programs.find(p => p.id === planId);
      if (data.accountId !== accountId || !plan) throw new Error();
      setSchedule(plan.schedule);
      setMessage('');
    } catch { setMessage('History unavailable. Close and reopen to retry.'); }
  }}>
    <summary className="cursor-pointer py-3">Original plan, amendments and actual workouts</summary>
    <p role="status">{message}</p>
    {schedule?.map((day, i) => <article className="border-t py-3" key={day.id}>
      <strong>{i + 1}. {day.name}{day.deload && ' · Deload'} · {day.status}</strong>
      <p>Original · {describe(day.original)}</p>
      <p>Effective · {describe(day.original) === describe(day.effective) ? 'unchanged' : describe(day.effective)}</p>
      {day.executionId && <a className="inline-block py-3 underline" href={'/trainer2/dev/executions/' + day.executionId}>View actual sets and swaps</a>}
    </article>)}
  </details>;
}
