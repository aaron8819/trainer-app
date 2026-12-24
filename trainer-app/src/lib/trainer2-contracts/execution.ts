import { amendmentBinding, amendmentPosition } from './plan-exercise-amendment';
import { exerciseAddition } from './add-exercise';
import { setAddition } from './add-set';
import { executionPositions, baseExecutionPositions, originalPositions } from '../engine/trainer2/execution-targets';
import { setSkip } from './skip-set';
import { exerciseSwap } from './exercise-swap';
import { occurrenceResolutionRead, skipBinding } from './skip-occurrence';
import { discardFact } from './discard-execution';
import { finishFact, reviewedResults, unrecordedTargets } from './workout-finish';
import { z } from 'zod';
import { weekRead } from './advance-week';
import { createDraftCommand, id, occurrence, stage, progressionIntent } from './draft';
import { hash, instructionSnapshot } from './activation';
import { canonicalJson } from './canonical-json';

import { savedSetResult } from './set-results';

export const START_POLICY = 'trainer2-start-v1';
export const startOccurrenceCommand = createDraftCommand.pick({ schemaVersion: true, actionId: true,
  originatingAccountId: true, deviceId: true, ownershipEpoch: true, dependsOn: true }).extend({
  commandType: z.literal('StartOccurrence'), target: z.object({ planId: id, occurrenceId: id }).strict(),
  expected: z.object({ planRevisionId: id, instructionEpoch: z.int().min(0), amendmentVersion: z.int().min(0).optional() }).strict(), intent: z.object({}).strict(),
}).strict();
export type StartOccurrenceCommand = z.infer<typeof startOccurrenceCommand>;

// Prescription values occur once. The execution-owned identity map contains no targets/defaults.
export const initialPrescription = z.object({ schemaVersion: z.literal(1), kind: z.literal('START'),
  provenance: z.literal('VERIFIED_START'), policyVersion: z.literal(START_POLICY),
  accountId: z.string().min(1), executionId: id, planId: id, revisionId: id, sourceContentHash: hash,
  amendment: amendmentBinding.optional(), startedAt: z.iso.datetime(), stage, occurrence, progression: progressionIntent, instructions: instructionSnapshot,
  positions: z.array(z.object({ id, sourcePositionId: id,
    targets: z.array(z.object({ id, sourceTargetId: id }).strict()) }).strict()),
}).strict().superRefine((s, ctx) => {
  const own = [s.executionId, ...s.positions.flatMap(p => [p.id, ...p.targets.map(t => t.id)])];
  const source = [s.planId, s.revisionId, s.stage.id, s.occurrence.id,
    ...s.occurrence.positions.flatMap(p => [p.id, ...p.targets.map(t => t.id)])];
  if (new Set(own).size !== own.length || own.some(id => source.includes(id)) ||
    new Set(source).size !== source.length || s.stage.id !== s.occurrence.stageId ||
    s.positions.length !== s.occurrence.positions.length || s.positions.some((p, i) => {
      const original = s.occurrence.positions[i];
      return p.sourcePositionId !== original.id || p.targets.length !== original.targets.length ||
        p.targets.some((t, j) => t.sourceTargetId !== original.targets[j].id);
    })) ctx.addIssue({ code: 'custom', message: 'Invalid execution source identity graph' });
});
export type InitialPrescription = z.infer<typeof initialPrescription>;
const previousPerformance = z.object({ positionId: id, sourcePositionId: id, executionId: id, workoutName: z.string(), finishedAt: z.iso.datetime(), results: z.array(savedSetResult).min(1) }).strict();
export const executionRead = z.object({ executionId: id, lifecycle: z.enum(['Open', 'Finished', 'Discarded']), discard: discardFact.nullable().optional(), finish: finishFact.nullable(),
  exerciseAdditions: z.array(exerciseAddition).optional(),
  additions: z.array(setAddition).optional(),
  swaps: z.array(exerciseSwap).optional(),
  skips: z.array(setSkip).optional(),
  setOptions: z.array(z.object({ positionId: id, executionId: id, result: savedSetResult }).strict()).optional(),
  firstSetLoads: z.array(z.object({ positionId: id, executionId: id, result: savedSetResult }).strict()).optional(),
  previous: z.array(previousPerformance).optional(), contentHash: hash, initial: initialPrescription, results: z.array(savedSetResult), history: z.array(savedSetResult).optional() }).strict().refine(v =>
    v.executionId === v.initial.executionId && (v.lifecycle === 'Discarded' ? !!v.discard && v.discard.actorAccountId === v.initial.accountId && v.results.length === 0 && v.history?.length === 0 : !v.discard) && (v.lifecycle === 'Finished' ? !!v.finish : !v.finish) && new Set(v.results.map(r => r.targetId)).size === v.results.length &&
    v.results.every(r => r.executionId === v.executionId && executionPositions(v).some(p => p.targets.some(t => t.id === r.targetId))));
export type ExecutionRead = z.infer<typeof executionRead>;
export async function validateExecutionRead(input: unknown, accountId: string, executionId?: string) {
  const value = executionRead.parse(input);
  const digest = async (data: unknown) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonicalJson(data)))), b => b.toString(16).padStart(2, '0')).join('');
  if (value.initial.accountId !== accountId || (executionId && value.executionId !== executionId) ||
    value.contentHash !== await digest(value.initial) || value.initial.instructions.contentHash !== await digest(value.initial.instructions.document))
    throw new Error('Invalid saved workout response');
  if (value.previous?.some(p => p.executionId === value.executionId || !originalPositions(value).some(o => o.id === p.positionId) || p.results.some(r => r.executionId !== p.executionId || !r.result) || p.finishedAt > value.initial.startedAt) || new Set(value.previous?.map(p => p.positionId)).size !== (value.previous?.length ?? 0)) throw new Error('Invalid previous performance');
  if (value.setOptions?.some(p => p.executionId === value.executionId || p.result.executionId !== p.executionId ||
    !p.result.result || !originalPositions(value).some(o => o.id === p.positionId)) ||
    new Set(value.setOptions?.map(p => p.positionId)).size !== (value.setOptions?.length ?? 0)) throw new Error('Invalid remembered set options');
  if (value.firstSetLoads?.some(p => p.executionId === value.executionId || p.result.executionId !== p.executionId ||
    !p.result.result?.measurement || !('value' in p.result.result.measurement) ||
    !originalPositions(value).some(o => o.id === p.positionId)) ||
    new Set(value.firstSetLoads?.map(p => p.positionId)).size !== (value.firstSetLoads?.length ?? 0)) throw new Error('Invalid first-set load');
  if (new Set(value.skips?.map(s => s.targetId)).size !== (value.skips?.length ?? 0) ||
    value.skips?.some(s => s.executionId !== value.executionId || !executionPositions(value).some(p => p.targets.some(t => t.id === s.targetId))) ||
    (value.lifecycle === 'Discarded' && value.skips?.length)) throw new Error('Invalid skip history');
  const addedIdentities = new Set<string>();
  const reserved = new Set([value.executionId, value.initial.planId, value.initial.revisionId, value.initial.stage.id, value.initial.occurrence.id,
    ...value.initial.positions.flatMap(p => [p.id, p.sourcePositionId, ...p.targets.flatMap(t => [t.id, t.sourceTargetId])])]);
  const exerciseActions = new Set<string>();
  for (const [i, a] of (value.exerciseAdditions ?? []).slice().sort((a,b) => a.content.ordinal-b.content.ordinal).entries()) {
    const p = a.content.position;
    if (a.executionId !== value.executionId || a.content.ordinal !== value.initial.positions.length+i+1 ||
      a.contentHash !== await digest(a.content) || exerciseActions.has(a.actionId) ||
      p.targets.some(t => t.classification !== 'working' || !t.required || t.reps.basis !== p.exercise.repBasis ||
        (t.measurement && (t.measurement.kind !== p.exercise.loadKind || t.measurement.convention !== p.exercise.convention)))) throw new Error('Invalid exercise addition');
    for (const id of [p.id, ...p.targets.map(t => t.id)]) {
      if (reserved.has(id) || addedIdentities.has(id)) throw new Error('Invalid exercise addition identity');
      addedIdentities.add(id);
    }
    exerciseActions.add(a.actionId);
  }
  if (value.lifecycle === 'Discarded' && value.exerciseAdditions?.length) throw new Error('Invalid exercise addition');
  const additionIds = new Set<string>(), additionActions = new Set<string>();
  const sourceIds = [value.initial.planId,value.initial.revisionId,value.initial.stage.id,value.initial.occurrence.id,
    ...value.initial.occurrence.positions.flatMap(p => [p.id,...p.targets.map(t => t.id)])];
  for (const owned of baseExecutionPositions(value)) {
    const additions = (value.additions ?? []).filter(a => a.content.positionId === owned.id).sort((a,b) => a.content.ordinal - b.content.ordinal);
    for (const [i,a] of additions.entries()) {
      const binding = a.content.assignment;
      const swap = value.swaps?.find(s => s.positionId === owned.id && s.version === binding.version);
      const exercise = swap?.content.exercise ?? originalPositions(value).find(p => p.id === owned.displayPositionId)!.exercise;
      if (a.executionId !== value.executionId || a.content.ordinal !== owned.targets.length + i + 1 ||
        binding.positionId !== owned.id || (binding.version === 0 ? binding.contentHash !== value.contentHash : !swap || swap.actionId !== binding.actionId || swap.contentHash !== binding.contentHash) ||
        canonicalJson(exercise) !== canonicalJson(a.content.exercise) || a.contentHash !== await digest(a.content) || additionIds.has(a.content.target.id) || additionActions.has(a.actionId) || sourceIds.includes(a.content.target.id) || addedIdentities.has(a.content.target.id) || exerciseActions.has(a.actionId) || a.content.target.id === value.executionId ||
        value.initial.positions.some(p => p.id === a.content.target.id || p.targets.some(t => t.id === a.content.target.id))) throw new Error('Invalid session addition');
      additionIds.add(a.content.target.id);additionActions.add(a.actionId);
    }
  }
  if (value.additions?.some(a => !baseExecutionPositions(value).some(p => p.id === a.content.positionId)) || (value.lifecycle === 'Discarded' && value.additions?.length)) throw new Error('Invalid session addition');
  const history = value.history ?? value.results;
  for (const owned of executionPositions(value)) {
    const chain = (value.swaps ?? []).filter(s => s.positionId === owned.id).sort((a,b) => a.version - b.version);
    for (const [i, swap] of chain.entries()) {
      const original = originalPositions(value).find(p => p.id === owned.displayPositionId)!;
      if (swap.executionId !== value.executionId || swap.version !== i + 1 || swap.previousActionId !== (chain[i-1]?.actionId ?? null) ||
        (swap.content.restoreOriginal && canonicalJson(swap.content.exercise) !== canonicalJson(original.exercise)) ||
        swap.content.positionId !== owned.id || swap.contentHash !== await digest(swap.content) ||
        swap.content.targets.length !== baseExecutionPositions(value).find(p => p.id === owned.id)!.targets.length + (value.additions ?? []).filter(a => a.content.positionId === owned.id && a.content.assignment.version < swap.version).length || swap.content.targets.some((t,j) => {
          const addition = value.additions?.find(a => a.content.target.id === t.id);
          const start = original.targets[j] ?? addition?.content.target;
          if (!start) return true;
          return t.id !== owned.targets[j]?.id || t.classification !== start.classification || t.required !== start.required ||
            t.rir !== start.rir || t.restSeconds !== start.restSeconds || (swap.content.restoreOriginal && !addition &&
              (canonicalJson(t.reps) !== canonicalJson(start.reps) || canonicalJson(t.measurement) !== canonicalJson(start.measurement)));
        })) throw new Error('Invalid exercise change history');
    }
    for (const result of history.filter(r => owned.targets.some(t => t.id === r.targetId))) {
      const binding = result.assignment;
      if (chain.length && (!binding || binding.version !== chain.length)) throw new Error('Invalid performed exercise');
      if (binding && (binding.positionId !== owned.id || (binding.version === 0 ? binding.contentHash !== value.contentHash :
        !chain.some(s => s.version === binding.version && s.actionId === binding.actionId && s.contentHash === binding.contentHash))))
        throw new Error('Invalid performed exercise');
    }
  }
  if (value.swaps?.some(s => !baseExecutionPositions(value).some(p => p.id === s.positionId)) ||
    new Set(value.swaps?.map(s => s.actionId)).size !== (value.swaps?.length ?? 0)) throw new Error('Invalid exercise change history');
  if (value.history) {
    if (history.some(r => r.executionId !== value.executionId || !value.results.some(c => c.targetId === r.targetId))) throw new Error('Invalid result history');
    for (const current of value.results) {
      const chain = history.filter(r => r.targetId === current.targetId).sort((a, b) => a.version - b.version);
      if (chain.length !== current.version || chain.some((r, i) => r.version !== i + 1 || r.performedSetId !== current.performedSetId || canonicalJson(r.assignment ?? null) !== canonicalJson(current.assignment ?? null)) ||
        canonicalJson(chain.at(-1)) !== canonicalJson(current)) throw new Error('Invalid result history');
    }
  }
  if (value.finish) {
    const atFinish = value.finish.expected.results.flatMap(binding => {
      if (binding.resultVersion === 0) return [];
      const revision = history.find(r => r.targetId === binding.targetId && r.version === binding.resultVersion && r.performedSetId === binding.performedSetId);
      if (!revision) throw new Error('Missing finish evidence');
      return [revision];
    });
    const original = { ...value, results: atFinish };
    if (canonicalJson(value.finish.expected) !== canonicalJson(reviewedResults(original)) ||
      canonicalJson(value.finish.unknownTargetIds) !== canonicalJson(unrecordedTargets(original).map(t => t.targetId).sort()))
      throw new Error('Invalid finish response');
  }
  return value;
}
const cursor = z.string().regex(/^[1-9][0-9]*$/);
export const startResponse = z.object({ replayed: z.boolean(), outcomeCursor: cursor,
  outcome: z.discriminatedUnion('status', [
    z.object({ status: z.literal('Accepted'), actionId: id, commandType: z.literal('StartOccurrence'), acceptedSequence: cursor,
      result: z.object({ executionId: id, planId: id, revisionId: id, occurrenceId: id, contentHash: hash }).strict() }).strict(),
    z.object({ status: z.enum(['Rejected', 'Conflict']), actionId: id, commandType: z.literal('StartOccurrence'), code: z.string().min(1) }).strict(),
  ]),
}).strict();
export const nextWorkoutRead = z.object({ acceptedSequence: skipBinding.shape.acceptedSequence, occurrences: z.array(occurrenceResolutionRead).min(1), accountId: z.string().min(1), planId: id, revisionId: id,
  amendment: amendmentBinding.nullable().optional(), effectiveOccurrences: z.array(occurrence).optional(), amendableIds: z.array(id).optional(), amendmentCandidates: z.array(amendmentPosition).optional(),
  week: weekRead.optional(), eligibleOccurrenceIds: z.array(id).optional(),
  instructionEpoch: z.int().min(0), lifecycle: z.enum(['Active', 'Completed']), occurrence: occurrence.nullable(), execution: executionRead.nullable() }).strict().refine(v => (v.week ? (v.lifecycle !== 'Completed' || v.occurrence === null) && (v.week.ready === (v.occurrence === null)) : (v.lifecycle === 'Completed') === (v.occurrence === null)) && (!v.execution || v.execution.lifecycle === 'Open') &&
  new Set(v.occurrences.map(o => o.occurrenceId)).size === v.occurrences.length &&
  (!v.week || (v.week.firstOccurrenceId === v.week.occurrenceIds[0] && v.week.occurrenceIds.every(id => v.occurrences.some(o => o.occurrenceId === id)) &&
    v.week.ready === v.week.occurrenceIds.every(id => v.occurrences.find(o => o.occurrenceId === id)?.status !== 'Pending') &&
    (!v.occurrence || v.week.occurrenceIds.includes(v.occurrence.id)) &&
    (!v.eligibleOccurrenceIds || v.eligibleOccurrenceIds.length === v.week.occurrenceIds.filter(id => v.occurrences.find(o => o.occurrenceId === id)?.status === 'Pending').length && v.eligibleOccurrenceIds.every(id => v.week!.occurrenceIds.includes(id))))) &&
  (!v.eligibleOccurrenceIds || (new Set(v.eligibleOccurrenceIds).size === v.eligibleOccurrenceIds.length &&
    v.eligibleOccurrenceIds.every(id => v.occurrences.some(o => o.occurrenceId === id && o.status === 'Pending')) &&
    (v.occurrence ? v.eligibleOccurrenceIds.includes(v.occurrence.id) : v.eligibleOccurrenceIds.length === 0))) &&
  (v.week ? !v.occurrence || v.occurrences.some(o => o.status === 'Pending' && o.occurrenceId === v.occurrence?.id) : (v.occurrences.find(o => o.status === 'Pending')?.occurrenceId ?? null) === (v.occurrence?.id ?? null)) &&
  v.occurrences.every(o => !o.skip || (o.skip.actorAccountId === v.accountId && o.skip.revisionId === v.revisionId && (!o.skip.planCompleted || v.lifecycle === 'Completed'))));
export type NextWorkoutRead = z.infer<typeof nextWorkoutRead>;
