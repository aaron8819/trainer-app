import { useState } from 'react';
import { catalog, catalogExercise } from '@/lib/engine/trainer2/catalog';
import type { NextWorkoutRead } from '@/lib/trainer2-contracts/execution';
import type { SeriesChange } from '@/lib/trainer2-contracts/plan-exercise-amendment';
import { control } from './DraftEditor';

export function SeriesEditor({ next, disabled, review }: {
  next: NextWorkoutRead; disabled: boolean; review: (change: SeriesChange) => void;
}) {
  const [key, setKey] = useState('');
  const [replacement, setReplacement] = useState('');
  const [sets, setSets] = useState('');
  const rows = (next.effectiveOccurrences ?? []).filter(o => next.amendableIds?.includes(o.id))
    .flatMap(day => day.positions.flatMap(p => p.sourceKey && p.exercise.kind === 'catalogSnapshot' &&
      p.targets.length && p.targets.every(t => t.classification === 'working' && t.required)
      ? [{ day, p, exercise: p.exercise, source: p.sourceKey }] : []));
  const choices = [...new Map(rows.map(row => [row.source, row])).values()];
  const selected = rows.filter(row => row.source === (key || choices[0]?.source));
  if (!selected.length) return null;
  const options = catalog.filter(e => selected.every(({ day, exercise }) => e.purpose === exercise.purpose &&
    e.repBasis === exercise.repBasis && !day.positions.some(p => p.exercise.kind === 'catalogSnapshot' && p.exercise.catalogId === e.id)));
  const entry = options.find(e => e.id === replacement);
  return <details className="py-2">
    <summary className="cursor-pointer font-semibold">Change remaining workouts</summary>
    <p>Updates the same exercise slot across unstarted workouts with required working sets. Deload weeks halve a new set count, rounded up. Changing exercises clears the prescribed weight.</p>
    <label>Workout and exercise<select className="block min-h-11 w-full" value={selected[0].source}
      onChange={e => { setKey(e.target.value); setReplacement(''); setSets(''); }}>
      {choices.map(row => <option key={row.source} value={row.source}>{row.day.name} · {row.exercise.name}</option>)}
    </select></label>
    <label>Replacement<select className="block min-h-11 w-full" value={replacement} onChange={e => setReplacement(e.target.value)}>
      <option value="">Keep existing exercises</option>
      {options.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
    </select></label>
    <label>Working sets<select className="block min-h-11 w-full" value={sets} onChange={e => setSets(e.target.value)}>
      <option value="">Keep existing sets</option>
      {Array.from({ length: 10 }, (_, i) => <option key={i}>{i + 1}</option>)}
    </select></label>
    <button className={control} disabled={disabled || (!entry && !sets)} onClick={() => review({
      positions: selected.map(({ day, p }) => ({ occurrenceId: day.id, positionId: p.id })),
      series: { exercise: entry ? catalogExercise(entry) : null, sets: sets ? Number(sets) : null },
    })}>Preview {selected.length} workouts</button>
  </details>;
}
