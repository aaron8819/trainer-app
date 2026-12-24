import type { CoachingEvidence } from '../../trainer2-contracts/coaching';
import type { ExecutionRead } from '../../trainer2-contracts/execution';
import type { PerformedResult } from '../../trainer2-contracts/set-results';
import { canonicalJson } from '../../trainer2-contracts/canonical-json';
import { currentAssignment, effectiveOccurrence } from './exercise-swap';
import { compatibleLoggingLoad } from './logging-prefill';

type Load = NonNullable<PerformedResult['measurement']>;
type SetEvidence = CoachingEvidence['exposures'][number]['sets'][number];

function sameLoad(a: Load, b: Load) {
  if (a.kind !== b.kind || a.convention !== b.convention) return false;
  if (a.kind === 'bodyweight' || b.kind === 'bodyweight') return true;
  return a.unit === b.unit && Number(a.value) === Number(b.value) && a.zeroMeaning === b.zeroMeaning;
}

export function coachingGoal(execution: ExecutionRead, evidence: CoachingEvidence, step?: number) {
  const { positionId } = evidence.assignment;
  const owned = execution.initial.positions.find(p => p.id === positionId);
  if (!owned || execution.executionId !== evidence.executionId || execution.lifecycle !== 'Open' ||
      canonicalJson(currentAssignment(execution, positionId)) !== canonicalJson(evidence.assignment)) return null;
  const position = effectiveOccurrence(execution).positions.find(p => p.id === owned.sourcePositionId);
  if (!position) return null;
  const planned = owned.targets.flatMap(t => {
    const target = position.targets.find(other => other.id === t.sourceTargetId);
    return target?.required && target.classification === 'working' ? [{ target, id: t.id }] : [];
  });
  const advice = (title: string, detail: string, load?: Load, reps?: number[],
    increment: 'none' | 'choose' | 'applied' = 'none') => ({ title, detail, load, reps, increment, targetIds: planned.map(p => p.id) });
  const baseline = advice('Set a baseline', 'Use the planned range and record reps, load and RIR for each working set.');
  const first = planned[0]?.target;
  if (!first || evidence.deload === null || first.rir === null) return baseline;
  if (evidence.deload) return advice('Deload', 'Follow the lighter week’s targets. Leave the planned reps in reserve.');
  const { min, max, basis } = first.reps;
  const effort = Number(first.rir);
  const sameRange = (t: SetEvidence['target']) => t.reps.basis === basis && t.reps.min === min && t.reps.max === max;
  if (planned.some(({ target }) => !sameRange(target) || target.rir !== first.rir)) return baseline;

  const reset = advice('Stay in range', 'Use the remaining set targets. A skipped set, changed load or effort miss resets the total.');
  const results = planned.map(p => execution.results.find(r => r.targetId === p.id));
  if (results.every(r => r?.result)) return advice('Working sets complete', 'Extra sets stay separate from progression.');
  if (planned.some((p, i) => {
    const row = results[i];
    if (!row) return execution.skips?.some(s => s.targetId === p.id);
    if (row.assignment ? canonicalJson(row.assignment) !== canonicalJson(evidence.assignment) : evidence.assignment.version > 0) return true;
    const r = row.result;
    return !r?.reps || r.reps.basis !== basis || r.reps.value < min || r.rirSource !== 'reported' || r.rir === null || Number(r.rir) < effort;
  })) return reset;

  const exposures: { reps: number[]; reserve: number; missed: boolean; total: number }[] = [];
  let load: Load | undefined;
  for (const { sets } of evidence.exposures) {
    if (sets.length !== planned.length) break;
    const weight = sets[0]?.result?.measurement;
    if (!weight || (load && !sameLoad(weight, load))) break;
    const reps: number[] = [];
    let reserve = 0, missed = false;
    for (const { target, result } of sets) {
      const plannedTarget = planned[reps.length].target;
      if (target.restSeconds !== plannedTarget.restSeconds ||
          canonicalJson(target.measurement) !== canonicalJson(plannedTarget.measurement)) break;
      if (!target.required || target.classification !== 'working' || !sameRange(target) || target.rir === null ||
          !result?.reps || result.reps.basis !== basis || result.rirSource !== 'reported' || result.rir === null || !result.measurement ||
          !sameLoad(result.measurement, weight) || !compatibleLoggingLoad(weight, target, position.exercise)) break;
      reps.push(result.reps.value);
      reserve += Number(result.rir);
      if (result.reps.value < min || Number(result.rir) < Math.max(effort, Number(target.rir))) missed = true;
    }
    if (reps.length !== sets.length) break;
    load = weight;
    exposures.push({ reps, reserve, missed, total: reps.reduce((a, b) => a + b, 0) });
  }
  const [last, prior, older] = exposures;
  if (!last || !load || (evidence.previousProgram && !prior)) return baseline;
  const previous = load;
  if (planned.some(({ target }) => !compatibleLoggingLoad(previous, target, position.exercise) ||
      (target.measurement && !sameLoad(previous, target.measurement))))
    return advice('Prescription changed', 'Follow the current load and establish a new comparison.');
  if (results.some(r => r && (!r.result?.measurement || !sameLoad(previous, r.result.measurement)))) return reset;
  const hold = (detail: string) => advice('Repeat the load', detail, previous);
  if (last.missed) return hold(prior?.missed ? 'Two workouts missed the rep or effort target. Review your setup and load.' :
    'Reach the rep range at the planned RIR before adding reps.');
  if (older && older.total > prior.total && prior.total > last.total) return hold('Reps declined twice. Review rest and setup.');
  if (prior && (last.reserve < prior.reserve || (last.reserve === prior.reserve && last.total < prior.total)))
    return hold('Effort rose or reps fell at the same effort. Repeat the last target before progressing.');

  if (last.reps.every(n => n >= max)) {
    if (previous.kind === 'bodyweight' || results.some(Boolean) || planned.some(p => p.target.measurement))
      return hold('Top of the range reached. Keep the current prescription.');
    if (!prior || prior.missed || prior.reps.some(n => n < max))
      return hold('Top of the range reached. Confirm it at the planned effort next time.');
    if (previous.unit !== 'lb') return hold('The original measurement uses a different unit. Confirm the available load before increasing.');
    if (!step || !Number.isFinite(step) || step <= 0 || step > 100)
      return advice('Repeat the load', 'Top of the range twice. Confirm an available increment.', previous, undefined, 'choose');
    const amount = Number(previous.value) + (previous.kind === 'assistance' ? -step : step);
    if (amount < 0 || amount > 9999) return advice('Repeat the load', 'Choose a smaller increment.', previous, undefined, 'choose');
    return advice(previous.kind === 'assistance' ? 'Try less assistance' : 'Try one increment',
      'Two workouts reached the top of the range. Start at ' + min + ' reps with ' + effort + ' RIR.',
      { ...previous, value: String(Number(amount.toFixed(6))) }, undefined, 'applied');
  }
  if (older && older.total === prior.total && prior.total === last.total &&
      older.reserve === prior.reserve && prior.reserve === last.reserve)
    return hold('Three workouts matched in reps and effort. Check rest and setup before adding work.');
  const reps = last.reps.map(n => Math.min(n, max));
  const total = reps.reduce((a, b) => a + b, 1);
  let left = total;
  for (const [i, row] of results.entries()) {
    if (row?.result?.reps) reps[i] = row.result.reps.value;
    left -= reps[i];
  }
  for (let i = 0; i < reps.length && left; i++) {
    if (results[i]) continue;
    const next = Math.min(max, Math.max(min, reps[i] + left));
    left -= next - reps[i];
    reps[i] = next;
  }
  if (left) return reset;
  return advice(total + ' total reps', 'Keep ' + effort + ' RIR across the working sets.', previous, reps);
}
