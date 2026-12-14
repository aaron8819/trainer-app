import { useState } from 'react';
import type { WorkoutIntent } from './training-summary';
import { exerciseTitle } from './exercise-title';

export function SessionBudget({ workout }: { workout: WorkoutIntent }) {
  const [minutes, setMinutes] = useState(45);
  const [requiredOnly, setRequiredOnly] = useState(false);
  const rows = workout.positions.map(position => ({
    position, sets: position.targets.filter(t => !requiredOnly || t.required),
  })).filter(row => row.sets.length);
  const sets = rows.flatMap(row => row.sets);
  if (!workout.positions.some(p => p.targets.length)) return null;
  const seconds = sets.reduce((total, target, i) => total +
    (target.reps.basis === 'perSide' ? 90 : 60) +
    (i === sets.length - 1 ? 0 : Number(target.restSeconds ?? 90)), 300 + rows.length * 60);
  const duration = sets.length ? Math.ceil(seconds / 60) : 0;
  return <details className="rounded-2xl border border-green-900/15 bg-white p-4">
    <summary className="cursor-pointer py-2 font-semibold">Time check · about {duration} min{requiredOnly && ' · required only'}</summary>
    <label>Time available
      <select className="ml-2 min-h-11" value={minutes} onChange={e => setMinutes(Number(e.target.value))}>
        {[20, 30, 45, 60, 75, 90, 120].map(m => <option key={m} value={m}>{m} min</option>)}
      </select>
    </label>
    {workout.positions.some(p => p.targets.some(t => !t.required)) &&
      <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={requiredOnly}
        onChange={e => setRequiredOnly(e.target.checked)} />Estimate required sets only</label>}
    <p aria-live="polite">{!sets.length ? 'No required sets' : duration > minutes ?
      'About ' + (duration - minutes) + ' min over budget' : 'About ' + (minutes - duration) + ' min to spare'}</p>
    <ul className="my-3">{rows.map(({ position, sets }) =>
      <li key={position.id}>{exerciseTitle(position.exercise)} · {sets.length} sets</li>)}</ul>
    <small>Preview only. Allows 5 min to prepare, 1 min per station and 1 min per set (90 seconds for per-side sets). Uses planned rest or 90 seconds between sets. Your workout stays unchanged.</small>
  </details>;
}
