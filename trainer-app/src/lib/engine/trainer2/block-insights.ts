import type { DraftDocument } from '../../trainer2-contracts/draft';
import type { ExecutionRead } from '../../trainer2-contracts/execution';
import { canonicalJson } from '../../trainer2-contracts/canonical-json';
import { executionPositions } from './execution-targets';
import { effectiveOccurrence } from './exercise-swap';
import { compatibleCatalogResult, compatibleLoggingLoad, sameLoggingExercise } from './logging-prefill';
import type { orderedWorkoutGroups } from './ordered-workouts';

type Position = DraftDocument['occurrences'][number]['positions'][number];
export type BlockWeeks = ReturnType<typeof orderedWorkoutGroups>;

// Project validated final results once. Keep added work in volume, outside planned comparisons.
export function summarizeSession(execution: ExecutionRead) {
  const actual = effectiveOccurrence(execution);
  const positions = executionPositions(execution);
  const saved = new Map(execution.results.map(row => [row.targetId, row.result]));
  const lifts = actual.positions.map((position: Position) => {
    const owned = positions.find(p => p.displayPositionId === position.id)!;
    const original = execution.initial.occurrence.positions.find(p => p.id === position.id);
    const sets = position.targets.flatMap(target => {
      if (target.classification !== 'working') return [];
      const id = owned.targets.find(t => t.displayTargetId === target.id)!.id;
      const result = saved.get(id);
      return [{ target, result, planned: !!original?.targets.some(t => t.id === target.id) }];
    });
    return { position, sets, logged: sets.filter(s => (s.result?.reps?.value ?? 0) > 0).length };
  });
  return { id: actual.id, executionId: execution.executionId, finishedAt: execution.finish!.finishedAt, lifts };
}

type Session = ReturnType<typeof summarizeSession>;
type Lift = Session['lifts'][number];

function primary(position: Position) {
  const exercise = position.exercise;
  return (exercise.kind === 'catalogSnapshot' && exercise.catalogFacts?.primaryMuscles[0]) || 'Unclassified';
}

export function weekVolume(week: BlockWeeks[number], sessions: ReadonlyMap<string, Session>) {
  const volume = new Map<string, { planned: number; logged: number }>();
  function bucket(position: Position) {
    const muscle = primary(position);
    if (!volume.has(muscle)) volume.set(muscle, { planned: 0, logged: 0 });
    return volume.get(muscle)!;
  }
  for (const { occurrence } of week.workouts) {
    for (const p of occurrence.positions)
      bucket(p).planned += p.targets.filter(t => t.classification === 'working').length;
    for (const lift of sessions.get(occurrence.id)?.lifts ?? [])
      bucket(lift.position).logged += lift.logged;
  }
  return [...volume].filter(([, counts]) => counts.planned || counts.logged);
}

function comparableSets(lift: Lift) {
  const planned = lift.sets.filter(s => s.planned);
  const complete = planned.flatMap(({ target, result }) => {
    if (!result?.reps?.value || result.rirSource !== 'reported' || result.rir === null || target.rir === null ||
        result.reps.basis !== target.reps.basis || !result.measurement ||
        !compatibleCatalogResult(result, lift.position.exercise) ||
        !compatibleLoggingLoad(result.measurement, target, lift.position.exercise)) return [];
    const measurement = result.measurement;
    const signature = canonicalJson({
      reps: target.reps, required: target.required, rest: target.restSeconds,
      prescription: target.measurement, kind: measurement.kind, convention: measurement.convention,
      unit: 'unit' in measurement ? measurement.unit : null,
      zero: 'zeroMeaning' in measurement ? measurement.zeroMeaning : null,
    });
    return [{ signature, reps: result.reps.value, minimum: target.reps.min,
      reserve: Number(result.rir), effort: Number(target.rir),
      load: 'value' in measurement ? Number(measurement.value) * (measurement.kind === 'assistance' ? -1 : 1) : 0 }];
  });
  return planned.length && complete.length === planned.length ? complete : null;
}

function comparablePair(current: Lift, previous?: Lift) {
  if (!previous || !current.position.sourceKey || previous.position.sourceKey !== current.position.sourceKey ||
      current.position.role !== previous.position.role ||
      !sameLoggingExercise(current.position.exercise, previous.position.exercise)) return null;
  const now = comparableSets(current), before = comparableSets(previous);
  if (!now || !before || now.length !== before.length || now.some((s, i) => s.signature !== before[i].signature))
    return null;
  return { now, before };
}

export function assessPair(current: Lift, previous?: Lift) {
  const pair = comparablePair(current, previous);
  if (!pair) return null;
  const { now, before } = pair;
  const repDelta = now.reduce((n, s, i) => n + s.reps - before[i].reps, 0);
  const reserveDelta = now.reduce((n, s, i) => n + s.reserve - before[i].reserve, 0);
  const targetDelta = now.reduce((n, s, i) => n + s.effort - before[i].effort, 0);
  if (now.some(s => s.reps < s.minimum || s.reserve < s.effort))
    return 'Below the rep or RIR target. Review the starting load and rest before adding work.';
  if (now.every((s, i) => s.load > before[i].load)) {
    const assistance = current.position.exercise.kind === 'catalogSnapshot' && current.position.exercise.loadKind === 'assistance';
    return (assistance ? 'Less assistance' : 'More weight') + ' on every set. Confirm this load before increasing volume.';
  }
  if (now.some((s, i) => s.load !== before[i].load)) return null;
  if (repDelta >= 0 && reserveDelta < 0 && reserveDelta >= targetDelta)
    return 'Effort increased as planned. Compare at the same effort before changing volume.';
  if (repDelta < 0 || reserveDelta < 0)
    return 'Fewer reps or less reserve. Review rest and effort before adding sets.';
  if (repDelta > 0) return '+' + repDelta + ' total reps at the same load. Keep this movement.';
  return reserveDelta > 0 ? 'Same reps with more reserve. Keep this movement.' :
    'Matched reps, effort and load. Keep this as your reference.';
}

// Only adjacent programmed weeks in a stable workout slot can compare.
export function blockTimeline(groups: BlockWeeks, sessions: ReadonlyMap<string, Session>) {
  return groups.flatMap((week, i) => week.workouts.flatMap(({ occurrence }) => {
    const current = sessions.get(occurrence.id);
    if (!current) return [];
    const prior = occurrence.workoutKey && !week.deload && !groups[i - 1]?.deload
      ? groups[i - 1]?.workouts.find(w => w.occurrence.workoutKey === occurrence.workoutKey) : undefined;
    const previous = prior && sessions.get(prior.occurrence.id);
    const lifts = current.lifts.map(lift => {
      const before = previous?.lifts.find(p => p.position.sourceKey === lift.position.sourceKey);
      const pair = comparablePair(lift, before);
      const sameLoad = pair && pair.now.every((s, j) => s.load === pair.before[j].load);
      const reps = sameLoad ? [pair.before, pair.now].map(sets => sets.reduce((n, s) => n + s.reps, 0)) : null;
      const reason = week.deload ? 'Deload' : !previous ? 'No adjacent working session' :
        !pair ? 'Different or incomplete working sets' : 'Load changed';
      return { ...lift, reps, reason, advice: assessPair(lift, before) };
    });
    return [{ ...current, lifts, week: i + 1, slot: occurrence.name, slotKey: occurrence.workoutKey,
      deload: week.deload, earlier: previous?.executionId }];
  })).sort((a, b) => b.finishedAt.localeCompare(a.finishedAt));
}

export function blockFindings(timeline: ReturnType<typeof blockTimeline>) {
  const seen = new Set<string>();
  return timeline.flatMap(row => {
    const earlier = row.earlier;
    if (row.deload || !row.slotKey || seen.has(row.slotKey)) return [];
    seen.add(row.slotKey);
    if (!earlier) return [];
    return row.lifts.flatMap(lift => !lift.advice ? [] : [{
      id: lift.position.id, advice: lift.advice, week: row.week, exercise: lift.position.exercise,
      slot: row.slot, earlier, later: row.executionId,
    }]);
  });
}
