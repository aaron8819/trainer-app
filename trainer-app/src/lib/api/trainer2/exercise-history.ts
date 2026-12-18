import type { Prisma } from '@prisma/client';
import { executionPositions } from '../../engine/trainer2/execution-targets';
import { currentAssignment, effectiveOccurrence } from '../../engine/trainer2/exercise-swap';
import { hasComparableExercise, samePerformancePosition, sameMeasurementSetup, sameLoggingExercise } from '../../engine/trainer2/logging-prefill';
import { savedDraftDocument } from '../../trainer2-contracts/draft';
import type { AssignedExerciseHistory, ExerciseHistoryRead } from '../../trainer2-contracts/exercise-history';
import { canonicalJson, integrityHash } from './integrity';
import { catalog, catalogExercise } from '../../engine/trainer2/catalog';
import type { ExecutionRead } from '../../trainer2-contracts/execution';
import type { PerformedResult } from '../../trainer2-contracts/set-results';
import { compatibleCustomHistory, compatiblePrevious } from './previous-performance';
import { readExecution, readHistoryExecutions } from './execution';
import type { ServerPrincipal } from './principal';

type Position = ExecutionRead['initial']['occurrence']['positions'][number];
const legacyBackExtension = catalogExercise(catalog.find(e => e.id === 't2:bodyweight-45-degree-back-extension')!);
const plateOptionalBackExtension = catalogExercise(catalog.find(e => e.id === 't2:45-degree-back-extension')!);

function isLegacyBackExtension(current: Position, source: Position) {
  return sameLoggingExercise(current.exercise, plateOptionalBackExtension) &&
    sameLoggingExercise(source.exercise, legacyBackExtension);
}

function historyCompatible(current: Position, source: Position, result: PerformedResult, currentResults: PerformedResult[]) {
  if (current.exercise.kind === 'authoredDescription') return compatibleCustomHistory(current, result, currentResults);
  if (!isLegacyBackExtension(current, source)) return compatiblePrevious(current, source, result, currentResults);
  // For this exact legacy movement, bodyweight is equivalent to no plates.
  // Use that equivalence only to qualify the comparison; return the recorded
  // bodyweight measurement unchanged and never use this rule for prefill.
  if (result.measurement?.kind !== 'bodyweight' || result.measurement.convention !== 'bodyweightOnly') return false;
  return compatiblePrevious(current, current, {
    ...result, measurement: { kind: 'addedLoad', convention: 'addedExternal', zeroMeaning: 'noAddedLoad', value: '0', unit: 'lb' },
  }, currentResults);
}

// A bounded, presentation-only read. Ambiguous occurrences stop the search, as in the existing prefill path.
export async function readExerciseHistory(tx: Prisma.TransactionClient, principal: ServerPrincipal, executionId: string, positionId: string, cursor?: string, view?: 'assigned'): Promise<ExerciseHistoryRead | AssignedExerciseHistory | null> {
  const current = await readExecution(tx, principal, executionId);
  if (!current || current.lifecycle === 'Discarded') return null;
  const ownedCurrent = executionPositions(current).find(p => p.id === positionId);
  const position = effectiveOccurrence(current).positions.find(p => p.id === ownedCurrent?.displayPositionId);
  if (!position) return null;
  const page: ExerciseHistoryRead = { executionId, positionId, limited: false, nextCursor: null, sessions: [] };
  const output = view === 'assigned' ? { ...page, assignment: currentAssignment(current, positionId) } : page;
  const planId = current.initial.planId;
  if (!hasComparableExercise(position, planId)) return output;
  if (position.exercise.kind === 'authoredDescription' &&
    effectiveOccurrence(current).positions.filter(p => samePerformancePosition(position, p, planId, planId)).length !== 1) {
    return { ...output, limited: true };
  }
  const boundary = cursor ? await tx.trainer2ExecutionFinish.findFirst({ where: { accountId: principal.accountId, executionId: cursor, finishedAt: { lte: new Date(current.initial.startedAt) } }, select: { executionId: true, finishedAt: true } }) : null;
  if (cursor && (!boundary || cursor === executionId)) return null;
  const candidates = await tx.trainer2ExecutionFinish.findMany({ where: { accountId: principal.accountId, executionId: { not: executionId }, finishedAt: { lte: new Date(current.initial.startedAt) }, ...(boundary ? { OR: [{ finishedAt: { lt: boundary.finishedAt } }, { finishedAt: boundary.finishedAt, executionId: { gt: boundary.executionId } }] } : {}) }, orderBy: [{ finishedAt: 'desc' }, { executionId: 'asc' }], take: 6, select: { executionId: true } });
  if (candidates.length > 5) output.nextCursor = candidates[4].executionId;
  const currentResults = current.results.flatMap(r => r.result && ownedCurrent?.targets.some(t => t.id === r.targetId) ? [r.result] : []);
  const ids = candidates.slice(0, 5).map(candidate => candidate.executionId);
  const matched: { initial: ExecutionRead['initial']; session: ExerciseHistoryRead['sessions'][number] }[] = [];
  for await (const source of readHistoryExecutions(tx, principal, ids)) {
    if (source?.lifecycle !== 'Finished' || !source.finish) continue;
    const matches = effectiveOccurrence(source).positions.filter(p => samePerformancePosition(position, p, planId, source.initial.planId) || isLegacyBackExtension(position, p));
    if (matches.length > 1) { output.limited = true; output.nextCursor = null; break; }
    if (!matches.length) continue;
    const match = matches[0], owned = executionPositions(source).find(p => p.displayPositionId === match.id);
    if (!owned) continue;
    const assignment = currentAssignment(source, owned.id);
    const candidates = owned.targets.flatMap((target, index) => {
      const saved = source.results.find(r => r.targetId === target.id);
      if (!saved?.result || (!saved.assignment && assignment.version > 0) || (saved.assignment && canonicalJson(saved.assignment) !== canonicalJson(assignment))) return [];
      return [{ number: index + 1, result: saved.result }];
    });
    const anchor = candidates.find(s => historyCompatible(position, match, s.result, currentResults));
    if (!anchor) continue;
    const sets = candidates.filter(s => {
      const r = s.result, a = anchor.result;
      return (!r.reps || r.reps.basis === a.reps?.basis) && (!r.measurement || (!!a.measurement && sameMeasurementSetup(r.measurement, a.measurement)));
    });
    matched.push({ initial: source.initial, session: { executionId: source.executionId,
      workoutName: source.initial.occurrence.name, finishedAt: source.finish.finishedAt, deload: null, sets } });
  }
  if (!matched.length) return output;
  const revisions = await tx.trainer2PlanRevision.findMany({
    where: { accountId: principal.accountId, OR: matched.map(({ initial }) => ({ id: initial.revisionId, planId: initial.planId })) },
    select: { id: true, planId: true, document: true, contentHash: true },
  });
  for (const revision of revisions) {
    if (integrityHash(canonicalJson(revision.document)) !== revision.contentHash) continue;
    const parsed = savedDraftDocument.safeParse(revision.document);
    if (!parsed.success) continue;
    for (const { initial, session } of matched) {
      if (revision.id !== initial.revisionId || revision.planId !== initial.planId || revision.contentHash !== initial.sourceContentHash) continue;
      if (parsed.data.occurrences.some(o => o.id === initial.occurrence.id && o.stageId === initial.stage.id)) {
        session.deload = parsed.data.builder?.weeks.find(w => w.stageId === initial.stage.id)?.deload ?? null;
      }
    }
  }
  output.sessions = matched.map(match => match.session);
  return output;
}
