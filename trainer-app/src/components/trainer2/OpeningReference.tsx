import { useEffect, useState } from 'react';
import { summarizeSession } from '@/lib/engine/trainer2/block-insights';
import { compatibleLoggingLoad, sameLoggingExercise } from '@/lib/engine/trainer2/logging-prefill';
import { validateExecutionRead, type NextWorkoutRead } from '@/lib/trainer2-contracts/execution';
import { loadLabel } from './pound-display';
import type { WorkoutIntent } from './training-summary';

type Position = WorkoutIntent['positions'][number];

export function openingReference(session: ReturnType<typeof summarizeSession>, focus: Position) {
  const target = focus.targets[0];
  const lift = session.lifts.find(l => l.position.sourceKey === focus.sourceKey);
  if (!focus.sourceKey || !lift || !target || target.classification !== 'working' ||
      !sameLoggingExercise(lift.position.exercise, focus.exercise)) return null;
  const first = lift.sets.find(set => set.planned);
  const result = first?.result;
  if (!first || !result?.reps?.value || result.reps.basis !== target.reps.basis) return null;
  // A historical positive load is displayable even when the original catalog
  // did not specify whether zero was valid. Never use this exception for prefill.
  const measurement = result.measurement;
  const legacyPositive = focus.exercise.kind === 'catalogSnapshot' && !focus.exercise.catalogFacts &&
    !target.measurement && measurement?.kind === 'externalLoad' && Number(measurement.value) > 0 &&
    focus.exercise.loadKind === measurement.kind && focus.exercise.convention === measurement.convention;
  if (!legacyPositive && !compatibleLoggingLoad(measurement, target, focus.exercise)) return null;
  const load = loadLabel(result.measurement);
  return { load, reps: result.reps.value, rir: result.rir };
}

export function OpeningReference({ next, workout, focus }: {
  next: NextWorkoutRead; workout: WorkoutIntent; focus: Position;
}) {
  const previous = next.effectiveOccurrences?.filter(o => workout.workoutKey && o.workoutKey === workout.workoutKey);
  const index = previous?.findIndex(o => o.id === workout.id) ?? -1;
  const prior = index > 0 ? previous?.[index - 1] : undefined;
  const row = prior && next.occurrences.find(r => r.occurrenceId === prior?.id && r.status === 'Finished');
  const id = row?.executionId;
  const [reference, set] = useState<ReturnType<typeof openingReference>>(null);
  useEffect(() => {
    if (!id || !prior) return;
    const controller = new AbortController();
    async function load(executionId: string) {
      const response = await fetch('/api/trainer2/executions/' + encodeURIComponent(executionId) + '?view=insights',
        { cache: 'no-store', signal: controller.signal });
      if (!response.ok) return;
      const saved = await validateExecutionRead(await response.json(), next.accountId, executionId);
      if (controller.signal.aborted || saved.lifecycle !== 'Finished' || saved.initial.planId !== next.planId ||
          saved.initial.occurrence.id !== prior?.id || saved.initial.revisionId !== next.revisionId) return;
      set(openingReference(summarizeSession(saved), focus));
    }
    void load(id).catch(() => { /* Prior results are optional. Keep the prescribed target visible. */ });
    return () => controller.abort();
  }, [id, prior, focus, next.accountId, next.planId, next.revisionId]);
  if (!reference) return null;
  return <span className="mt-2 block text-base">
    Previous first set · {reference.load} × {reference.reps}{reference.rir !== null && ' · ' + reference.rir + ' RIR'}
  </span>;
}
