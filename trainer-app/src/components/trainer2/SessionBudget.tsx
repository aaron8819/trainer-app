import { useState } from 'react';
import { fitSession, priorityMuscles, type StationChoice } from '@/lib/engine/trainer2/session-fit';
import type { WorkoutIntent } from './training-summary';
import { exerciseTitle } from './exercise-title';
import styles from './TrainingOverview.module.css';

export function SessionBudget({ workout, limit }: {
  workout: WorkoutIntent;
  limit?: { minutes: number; setMinutes: (value: number) => void };
}) {
  const [localMinutes, setLocalMinutes] = useState(45);
  const { minutes, setMinutes } = limit ?? { minutes: localMinutes, setMinutes: setLocalMinutes };
  const [priority, setPriority] = useState('');
  const [requiredOnly, setRequiredOnly] = useState(false);
  const [choices, setChoices] = useState(new Map<string, StationChoice>());
  const muscles = [...new Set(workout.positions.flatMap(priorityMuscles))];
  const prescribedSets = workout.positions.reduce((sum, p) => sum + p.targets.length, 0);
  if (!prescribedSets) return null;
  const plan = fitSession(workout, { minutes, priority, requiredOnly, choices });
  function toggle(id: string, value: StationChoice) {
    const next = new Map(choices);
    if (next.get(id) === value) next.delete(id);
    else next.set(id, value);
    setChoices(next);
  }
  return <details id="studio-time" className={styles.budget}>
    <summary>{limit ? 'Time & equipment' : 'Time check'} · about {plan.full} min{requiredOnly && ' · required only'}</summary>
    {limit && <p className={styles.support}>Mark unavailable exercises Out to compare timing. Confirm any swaps in the workout.</p>}
    <p className={styles.support}>Preview only. Start opens the full workout ({prescribedSets} {prescribedSets === 1 ? 'set' : 'sets'}). Nothing is skipped automatically.</p>
    <div className={styles.meter}>
      <label>Time available
        <input type="range" min={15} max={120} step={5} value={minutes}
          aria-valuetext={minutes + ' minutes'} onChange={e => setMinutes(Number(e.target.value))} />
        <strong>{minutes} min</strong>
      </label>
      <div className="flex flex-wrap gap-1">{[25, 35, 45, 60].map(m =>
        <button key={m} type="button" aria-pressed={minutes === m} onClick={() => setMinutes(m)}>{m}m</button>)}</div>
      <p aria-live="polite">{!plan.sets ? 'No exercises fit' :
        plan.duration + ' min · ' + plan.sets + ' of ' + plan.total + ' sets · ' +
        (plan.duration > minutes ? (plan.duration - minutes) + ' min over budget' : (minutes - plan.duration) + ' min to spare')}</p>
    </div>
    {muscles.length > 0 && <label>Prioritize
      <select className="ml-2 min-h-11 max-w-full" value={priority} onChange={e => setPriority(e.target.value)}>
        <option value="">Balanced</option>
        {muscles.map(m => <option key={m}>{m}</option>)}
      </select>
    </label>}
    {workout.positions.some(p => p.targets.some(t => !t.required)) &&
      <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={requiredOnly}
        onChange={e => setRequiredOnly(e.target.checked)} />Estimate required sets only</label>}
    <ul className="my-3">{plan.rows.map((row, index) => {
      const name = exerciseTitle(workout.positions[index].exercise);
      return <li key={row.id} data-included={row.included}>
        <div className={styles.grow}><strong>{name}</strong><small>{row.sets} sets · {row.reason}</small></div>
        <button type="button" aria-label={'Keep ' + name} aria-pressed={row.choice === 'keep'} disabled={!row.sets}
          onClick={() => toggle(row.id, 'keep')}>Keep</button>
        <button type="button" aria-label={'Unavailable ' + name} aria-pressed={row.choice === 'omit'} disabled={!row.sets}
          onClick={() => toggle(row.id, 'omit')}>Out</button>
      </li>;
    })}</ul>
    <details><summary>How time is estimated</summary>
      <p className={styles.support}>5 min to prepare, 1 min per station and 1 min per set (90 seconds per side-based set).
        Includes planned rest or 90 seconds between sets. Pinned lifts come first, then main lifts, your priority, secondary lifts and new muscle groups.</p>
    </details>
  </details>;
}
