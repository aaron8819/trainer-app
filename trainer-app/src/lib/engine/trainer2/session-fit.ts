import { resolveRestSeconds } from './rest';
import type { DraftDocument } from '@/lib/trainer2-contracts/draft';

type Workout = DraftDocument['occurrences'][number];
export type StationChoice = 'keep' | 'omit';
type Options = {
  minutes: number;
  priority?: string;
  choices?: ReadonlyMap<string, StationChoice>;
  requiredOnly?: boolean;
};

export function priorityMuscles(position: Workout['positions'][number]) {
  const exercise = position.exercise;
  return exercise.kind === 'catalogSnapshot' ? exercise.catalogFacts?.primaryMuscles ?? [] : [];
}

// Time previews are advisory. Never return a draft or an execution payload.
export function fitSession(workout: Workout, { minutes, priority, choices, requiredOnly }: Options) {
  const rows = workout.positions.map(position => {
    const sets = position.targets.filter(t => !requiredOnly || t.required);
    const seconds = sets.reduce((sum, t) => sum + (t.reps.basis === 'perSide' ? 90 : 60) +
      resolveRestSeconds(position.role, t.restSeconds), 60);
    const choice = choices?.get(position.id);
    const included = !!sets.length && choice === 'keep';
    return {
      id: position.id, sets: sets.length, seconds, rest: resolveRestSeconds(position.role, sets.at(-1)?.restSeconds),
      muscles: priorityMuscles(position), role: position.role, choice, included,
      reason: !sets.length ? 'Optional only' : included ? 'Pinned' :
        choice === 'omit' ? 'Unavailable' : 'Outside time budget',
    };
  });

  // Five minutes of preparation and one minute per station. The last set has no trailing rest.
  function duration(selected: typeof rows) {
    const last = selected.at(-1);
    return last ? Math.ceil((selected.reduce((sum, row) => sum + row.seconds, 300) - last.rest) / 60) : 0;
  }
  const covered = new Set(rows.filter(r => r.included).flatMap(r => r.muscles));
  const included = () => rows.filter(r => r.included);
  // Rank again after each addition so a new muscle group breaks ties between accessories.
  for (;;) {
    const candidates = rows.filter(r => r.sets && !r.included && !r.choice).map(row => {
      const extra = row.muscles.find(m => !covered.has(m));
      const rank = row.role === 'Main lift' ? 0 : priority && row.muscles.includes(priority) ? 1 :
        row.role === 'Secondary lift' ? 2 : extra ? 3 : 4;
      const reason = ['Main lift', 'Your priority', 'Secondary lift', 'Adds ' + extra, 'Fits remaining time'][rank];
      return { row, rank, reason };
    }).sort((a, b) => a.rank - b.rank);
    const best = candidates.find(({ row }) => duration(rows.filter(r => r.included || r === row)) <= minutes);
    if (!best) break;
    best.row.included = true;
    best.row.reason = best.reason;
    best.row.muscles.forEach(m => covered.add(m));
  }
  return {
    rows, duration: duration(included()), full: duration(rows.filter(r => r.sets)),
    sets: included().reduce((sum, row) => sum + row.sets, 0),
    total: rows.reduce((sum, row) => sum + row.sets, 0),
  };
}
