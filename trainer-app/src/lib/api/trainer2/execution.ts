import type { Trainer2Execution, Trainer2ExecutionDiscard, Trainer2ExecutionFinish, Trainer2SetResultRevision } from '@prisma/client';
import { readPlanAmendments } from './plan-amendments-read';
import { amendedOccurrence, pendingBackExtensionPositions } from '../../engine/trainer2/plan-exercise-amendment';
import { readExerciseAdditions } from './exercise-additions-read';
import { readSetAdditions } from './set-additions-read';
import { readExerciseSwaps } from './exercise-swap';
import { readSetSkips } from './skip-set';
import { authoredWeeks, eligibleCurrentWeekOccurrences } from '../../engine/trainer2/occurrence-resolution';
import { readOccurrenceResolution } from './occurrence-resolution';
import { finishBinding } from '../../trainer2-contracts/workout-finish';
import { savedSetResult } from '../../trainer2-contracts/set-results';
import { setSkip } from '../../trainer2-contracts/skip-set';
import { setAddition } from '../../trainer2-contracts/add-set';
import { exerciseAddition } from '../../trainer2-contracts/add-exercise';
import { exerciseSwap } from '../../trainer2-contracts/exercise-swap';
import { randomUUID } from 'node:crypto';
import type { Prisma, PrismaClient } from '@prisma/client';
import { initialPrescription, START_POLICY, startOccurrenceCommand, type ExecutionRead } from '../../trainer2-contracts/execution';
import { readSavedDocument } from '../../engine/trainer2/planning';
import { restrictionIssues } from '../../engine/trainer2/instructions';
import { reviewPlan } from '../../engine/trainer2/plan-review';
import { authorizeAccount, type ServerPrincipal } from './principal';
import { acceptCommand, CommandFailure } from './command';
import { readInstructions } from './instructions';
import { canonicalJson, integrityHash } from './integrity';

type DB = Prisma.TransactionClient;
export class InvalidStartSnapshot extends Error { constructor() { super('INVALID_START_SNAPSHOT'); } }
export async function activeSource(tx: DB, accountId: string, planId: string, allowCompleted = false) {
  const plan = await tx.trainer2Plan.findFirst({ where: { id: planId, accountId, tombstonedAt: null } });
  if (!plan) throw new CommandFailure('NOT_FOUND');
  if (plan.lifecycle !== 'Active' && !(allowCompleted && plan.lifecycle === 'Completed')) throw new CommandFailure('PLAN_NOT_ACTIVE', true);
  if (plan.currentRevisionId !== plan.initialApprovedRevisionId) throw new CommandFailure('INVALID_ACTIVATED_REVISION');
  const revision = await tx.trainer2PlanRevision.findFirstOrThrow({ where: { id: plan.currentRevisionId, planId, accountId } });
  const intent = readSavedDocument(revision.document);
  if (integrityHash(canonicalJson(intent)) !== revision.contentHash || reviewPlan(intent).length || !intent.progression)
    throw new CommandFailure('INVALID_SAVED_PLAN');
  return { plan, revision, intent };
}
export async function readExecution(tx: DB, principal: ServerPrincipal, executionId: string): Promise<ExecutionRead | null> {
  await authorizeAccount(tx, principal);
  const row = await tx.trainer2Execution.findFirst({ where: { id: executionId, accountId: principal.accountId } });
  if (!row) return null;
  const initial = validatedStart(row, principal.accountId);
  const revisions = await tx.trainer2SetResultRevision.findMany({ where: { accountId: principal.accountId, executionId: row.id }, orderBy: [{ targetId: 'asc' }, { version: 'desc' }] });
  const skips = await readSetSkips(tx, principal.accountId, row.id);
  const exerciseAdditions = await readExerciseAdditions(tx, principal.accountId, row.id);
  const additions = await readSetAdditions(tx, principal.accountId, row.id);
  const swaps = await readExerciseSwaps(tx, principal.accountId, row.id);
  const finish = await tx.trainer2ExecutionFinish.findUnique({ where: { executionId: row.id } });
  const discard = await tx.trainer2ExecutionDiscard.findUnique({ where: { executionId: row.id } });
  return assembleExecution(row, initial, { revisions, skips, exerciseAdditions, additions, swaps, finish, discard });
}

function validatedStart(row: Trainer2Execution, accountId: string) {
  const parsed = initialPrescription.safeParse(row.initialPrescription);
  if (!parsed.success) throw new InvalidStartSnapshot();
  const initial = parsed.data;
  if (!['Open', 'Finished', 'Discarded'].includes(row.lifecycle) || initial.executionId !== row.id || initial.accountId !== accountId ||
    initial.planId !== row.planId || initial.revisionId !== row.revisionId || initial.occurrence.id !== row.occurrenceId ||
    initial.startedAt !== row.startedAt.toISOString() || canonicalJson(initial) !== row.canonicalContent ||
    integrityHash(row.canonicalContent) !== row.contentHash) throw new InvalidStartSnapshot();
  return initial;
}

type ExecutionFacts = {
  revisions: Trainer2SetResultRevision[];
  skips: Awaited<ReturnType<typeof readSetSkips>>;
  exerciseAdditions: Awaited<ReturnType<typeof readExerciseAdditions>>;
  additions: Awaited<ReturnType<typeof readSetAdditions>>;
  swaps: Awaited<ReturnType<typeof readExerciseSwaps>>;
  finish: Trainer2ExecutionFinish | null;
  discard: Trainer2ExecutionDiscard | null;
};

function assembleExecution(row: Trainer2Execution, initial: ExecutionRead['initial'], facts: ExecutionFacts): ExecutionRead {
  const { revisions, skips, exerciseAdditions, additions, swaps, finish, discard } = facts;
  const history = revisions.map(r => savedSetResult.parse({ executionId: r.executionId, targetId: r.targetId, performedSetId: r.performedSetId, version: r.version, result: r.result, reason: r.reason, actionId: r.actionId, recordedAt: r.recordedAt.toISOString(), ...(r.assignment ? { assignment: r.assignment } : {}) }));
  const seen = new Set<string>();
  const results = history.filter(r => {
    if (seen.has(r.targetId)) return false;
    seen.add(r.targetId);
    return true;
  });
  if ((row.lifecycle === 'Finished') !== !!finish) throw new InvalidStartSnapshot();
  if ((row.lifecycle === 'Discarded') !== !!discard || (discard && (revisions.length || skips.length || additions.length || exerciseAdditions.length))) throw new InvalidStartSnapshot();
  return { exerciseAdditions, additions, swaps, skips, discard: discard ? { actionId: discard.actionId, actorAccountId: discard.accountId, discardedAt: discard.discardedAt.toISOString() } : null, executionId: row.id, lifecycle: row.lifecycle as 'Open' | 'Finished' | 'Discarded', contentHash: row.contentHash, initial, results, history,
    finish: finish ? { actionId: finish.actionId, finishedAt: finish.finishedAt.toISOString(), expected: finishBinding.parse(finish.expected),
      unknownTargetIds: finish.unknownTargetIds as string[], planCompleted: finish.planCompleted } : null };
}
// History consumers stop on ambiguity or a gap. Fetch the bounded page together,
// but validate in candidate order so an unreachable older row cannot fail the page.
export async function* readHistoryExecutions(tx: DB, principal: ServerPrincipal, ids: string[]) {
  if (!ids.length) return;
  if (ids.length > 5) throw new RangeError('History page exceeds five executions');
  await authorizeAccount(tx, principal);
  const { accountId } = principal;
  const rows = await tx.trainer2Execution.findMany({ where: { accountId, id: { in: ids } } });
  const where = { accountId, executionId: { in: ids } };
  const revisions = await tx.trainer2SetResultRevision.findMany({
    where, orderBy: [{ targetId: 'asc' }, { version: 'desc' }],
  });
  const skips = await tx.trainer2SetSkip.findMany({
    where, orderBy: { targetId: 'asc' },
    select: { executionId: true, targetId: true, actionId: true, skippedAt: true },
  });
  const additionFields = { executionId: true, actionId: true, contentHash: true, content: true, recordedAt: true } as const;
  const exercises = await tx.trainer2ExerciseAddition.findMany({
    where, orderBy: { ordinal: 'asc' }, select: additionFields,
  });
  const additions = await tx.trainer2SetAddition.findMany({
    where, orderBy: [{ positionId: 'asc' }, { ordinal: 'asc' }], select: additionFields,
  });
  const swaps = await tx.trainer2ExerciseSwap.findMany({
    where, orderBy: [{ positionId: 'asc' }, { version: 'asc' }],
    select: { ...additionFields, positionId: true, version: true, previousActionId: true, instructionEpoch: true },
  });
  const finishes = await tx.trainer2ExecutionFinish.findMany({ where });
  const discards = await tx.trainer2ExecutionDiscard.findMany({ where });

  for (const id of ids) {
    const row = rows.find(r => r.id === id);
    if (!row) { yield null; continue; }
    const belongs = (r: { executionId: string }) => r.executionId === id;
    yield assembleExecution(row, validatedStart(row, accountId), {
      revisions: revisions.filter(belongs),
      skips: skips.filter(belongs).map(r => setSkip.parse({ ...r, skippedAt: r.skippedAt.toISOString() })),
      exerciseAdditions: exercises.filter(belongs).map(r => exerciseAddition.parse({ ...r, recordedAt: r.recordedAt.toISOString() })),
      additions: additions.filter(belongs).map(r => setAddition.parse({ ...r, recordedAt: r.recordedAt.toISOString() })),
      swaps: swaps.filter(belongs).map(r => exerciseSwap.parse({ ...r, recordedAt: r.recordedAt.toISOString() })),
      finish: finishes.find(belongs) ?? null,
      discard: discards.find(belongs) ?? null,
    });
  }
}

export async function readNextWorkout(tx: DB, principal: ServerPrincipal, planId: string) {
  await authorizeAccount(tx, principal);
  const { plan, revision, intent: originalIntent } = await activeSource(tx, principal.accountId, planId, true);
  const amendments = await readPlanAmendments(tx, principal.accountId, planId);
  const intent = { ...originalIntent, occurrences: originalIntent.occurrences.map(o => amendedOccurrence(o, amendments.contents)) };
  const open = await tx.trainer2Execution.findFirst({ where: { accountId: principal.accountId, planId, lifecycle: 'Open' } });
  const resolution = await readOccurrenceResolution(tx, principal.accountId, planId);
  const state = await tx.trainer2AccountTrainingState.findUniqueOrThrow({ where: { accountId: principal.accountId } });
  const started = await tx.trainer2Execution.findMany({ where: { accountId: principal.accountId, planId }, select: { occurrenceId: true } });
  const unavailable = new Set([...resolution.resolvedIds, ...started.map(e => e.occurrenceId)]);
  const amendableIds = plan.lifecycle === 'Active' ? intent.occurrences.filter(o => !unavailable.has(o.id)).map(o => o.id) : [];
  const candidates = plan.lifecycle === 'Active' ? pendingBackExtensionPositions(intent, unavailable) : [];
  const weeks = authoredWeeks(intent.occurrences), week = weeks[plan.currentWeekIndex];
  if (!week) throw new InvalidStartSnapshot();
  const eligible = eligibleCurrentWeekOccurrences(intent.occurrences, resolution.resolvedIds, plan.currentWeekIndex);
  return { amendableIds, amendment: amendments.binding, effectiveOccurrences: intent.occurrences, amendmentCandidates: candidates, accountId: principal.accountId, planId, revisionId: revision.id, acceptedSequence: state.acceptedSequence.toString(),
    week: { index: plan.currentWeekIndex, firstOccurrenceId: week[0].id, occurrenceIds: week.map(o => o.id),
      ready: week.every(o => resolution.resolvedIds.has(o.id)),
      final: plan.currentWeekIndex === weeks.length - 1 },
    eligibleOccurrenceIds: plan.lifecycle === 'Completed' ? [] : eligible.map(o => o.id),
    occurrences: intent.occurrences.map(o => {
      const skip = resolution.skips.find(s => s.occurrenceId === o.id);
      return { executionId: resolution.finished.find(e => e.occurrenceId === o.id)?.id ?? null, occurrenceId: o.id, name: o.name, stageName: intent.stages.find(s => s.id === o.stageId)!.name,
        status: skip ? 'Skipped' : resolution.resolvedIds.has(o.id) ? 'Finished' : 'Pending',
        skip: skip ? { actionId: skip.actionId, actorAccountId: skip.accountId, revisionId: skip.revisionId, skippedAt: skip.skippedAt.toISOString(), planCompleted: skip.planCompleted } : null };
    }),
    instructionEpoch: (await readInstructions(tx, principal.accountId)).epoch,
    lifecycle: plan.lifecycle, occurrence: plan.lifecycle === 'Completed' ? null : eligible[0] ?? null, execution: open ? await readExecution(tx, principal, open.id) : null };
}
export async function startOccurrence(db: PrismaClient, principal: ServerPrincipal, input: unknown) {
  const command = startOccurrenceCommand.parse(input);
  return acceptCommand(db, principal, input, command, async tx => {
    const { plan, revision, intent: originalIntent } = await activeSource(tx, principal.accountId, command.target.planId);
    const amendments = await readPlanAmendments(tx, principal.accountId, command.target.planId);
    if ((command.expected.amendmentVersion ?? 0) !== (amendments.binding?.version ?? 0)) throw new CommandFailure('STALE_AMENDMENT', true);
    const intent = { ...originalIntent, occurrences: originalIntent.occurrences.map(o => amendedOccurrence(o, amendments.contents)) };
    if (revision.id !== command.expected.planRevisionId) throw new CommandFailure('STALE_REVISION', true);
    const occurrence = intent.occurrences.find(o => o.id === command.target.occurrenceId);
    if (!occurrence) throw new CommandFailure('OCCURRENCE_NOT_FOUND');

    const existing = await tx.trainer2Execution.findFirst({ where: { accountId: principal.accountId, occurrenceId: occurrence.id, lifecycle: { not: 'Discarded' } } });
    if (existing) throw new CommandFailure('ALREADY_STARTED', true);
    const { resolvedIds } = await readOccurrenceResolution(tx, principal.accountId, command.target.planId);
    if (!eligibleCurrentWeekOccurrences(intent.occurrences, resolvedIds, plan.currentWeekIndex).some(o => o.id === occurrence.id)) throw new CommandFailure('OCCURRENCE_NOT_CURRENT_WEEK', true);
    if (await tx.trainer2Execution.findFirst({ where: { accountId: principal.accountId, lifecycle: 'Open' } }))
      throw new CommandFailure('OPEN_EXECUTION_CONFLICT', true);
    const instructions = await readInstructions(tx, principal.accountId);
    if (instructions.epoch !== command.expected.instructionEpoch) throw new CommandFailure('STALE_INSTRUCTIONS', true);
    const startedAt = new Date();
    if (restrictionIssues(instructions.document, command.target.planId, intent, startedAt.toISOString(), revision.id)
      .some(issue => issue.occurrenceId === occurrence.id)) throw new CommandFailure('UNRESOLVED_EXCLUSION');
    const executionId = randomUUID();
    const initial = initialPrescription.parse({ schemaVersion: 1, kind: 'START', provenance: 'VERIFIED_START', policyVersion: START_POLICY,
      accountId: principal.accountId, executionId, planId: command.target.planId, revisionId: revision.id, sourceContentHash: revision.contentHash,
      ...(amendments.binding ? { amendment: amendments.binding } : {}), startedAt: startedAt.toISOString(), stage: intent.stages.find(s => s.id === occurrence.stageId), occurrence,
      progression: intent.progression, instructions, positions: occurrence.positions.map(p => ({ id: randomUUID(), sourcePositionId: p.id,
        targets: p.targets.map(t => ({ id: randomUUID(), sourceTargetId: t.id })) })) });
    const canonicalContent = canonicalJson(initial), contentHash = integrityHash(canonicalContent);
    // No semantic failure after the first domain write; infrastructure errors roll back the whole action.
    await tx.trainer2Execution.create({ data: { id: executionId, accountId: principal.accountId, planId: command.target.planId,
      revisionId: revision.id, occurrenceId: occurrence.id, actionId: command.actionId, startedAt,
      initialPrescription: initial, canonicalContent, contentHash } });
    return { executionId, planId: command.target.planId, revisionId: revision.id, occurrenceId: occurrence.id, contentHash };
  });
}
