import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { summarizeSession } from '@/lib/engine/trainer2/block-insights';
import { compatibleLoggingLoad, sameLoggingExercise } from '@/lib/engine/trainer2/logging-prefill';
import { validateExecutionRead, type ExecutionRead, type NextWorkoutRead } from '@/lib/trainer2-contracts/execution';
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
  return { load, reps: result.reps.value, rir: result.rirSource === 'reported' ? result.rir : null };
}

const PreviousSession = createContext<ExecutionRead | null | undefined>(undefined);

export function usePreviousSession() {
  return useContext(PreviousSession);
}

function useFinishedWorkout(next: NextWorkoutRead, workout: WorkoutIntent, enabled: boolean) {
  const occurrences = next.effectiveOccurrences ?? [];
  const index = occurrences.findIndex(o => o.id === workout.id);
  const prior = enabled && workout.workoutKey && index > 0
    ? occurrences.slice(0, index).reverse().find(o => o.workoutKey === workout.workoutKey &&
      next.occurrences.some(row => row.occurrenceId === o.id && row.status === 'Finished'))
    : undefined;
  const id = prior && next.occurrences.find(row => row.occurrenceId === prior.id)?.executionId;
  const [savedSession, setSession] = useState<ExecutionRead | null>(null);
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
      setSession(saved);
    }
    void load(id).catch(() => { /* Prior results are optional. Keep the prescribed target visible. */ });
    return () => controller.abort();
  }, [id, prior, next.accountId, next.planId, next.revisionId]);
  return savedSession && savedSession.executionId === id && savedSession.initial.occurrence.id === prior?.id &&
    savedSession.initial.planId === next.planId && savedSession.initial.revisionId === next.revisionId &&
    savedSession.initial.accountId === next.accountId ? savedSession : null;
}

export function PreviousWorkoutProvider({ next, workout, children }: {
  next: NextWorkoutRead; workout: WorkoutIntent; children: ReactNode;
}) {
  const session = useFinishedWorkout(next, workout, true);
  return <PreviousSession.Provider value={session}>{children}</PreviousSession.Provider>;
}

export function OpeningReference({ next, workout, focus }: {
  next: NextWorkoutRead; workout: WorkoutIntent; focus: Position;
}) {
  const shared = usePreviousSession();
  const standalone = useFinishedWorkout(next, workout, shared === undefined);
  const saved = shared === undefined ? standalone : shared;
  const reference = saved && openingReference(summarizeSession(saved), focus);
  if (!reference) return null;
  return <span className="mt-2 block text-base">
    Previous first set · {reference.load} × {reference.reps}{reference.rir !== null && ' · ' + reference.rir + ' RIR'}
  </span>;
}
