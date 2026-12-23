import type { Prisma } from '@prisma/client';
import { currentAssignment, effectiveOccurrence } from '../../engine/trainer2/exercise-swap';
import { sameLoggingExercise } from '../../engine/trainer2/logging-prefill';
import { savedDraftDocument } from '../../trainer2-contracts/draft';
import type { CoachingEvidence } from '../../trainer2-contracts/coaching';
import { canonicalJson, integrityHash } from './integrity';
import { readExecution, readHistoryExecutions } from './execution';
import type { ServerPrincipal } from './principal';

export async function readCoachingEvidence(tx: Prisma.TransactionClient, principal: ServerPrincipal,
  executionId: string, positionId: string): Promise<CoachingEvidence | null> {
  const current = await readExecution(tx, principal, executionId);
  if (!current || current.lifecycle !== 'Open') return null;
  const { planId, revisionId, occurrence, sourceContentHash } = current.initial;
  const binding = current.initial.positions.find(p => p.id === positionId);
  const position = effectiveOccurrence(current).positions.find(p => p.id === binding?.sourcePositionId);
  if (!position) return null;
  const output: CoachingEvidence = {
    executionId, assignment: currentAssignment(current, positionId), deload: null, exposures: [],
  };
  if (!occurrence.workoutKey || !('sourceKey' in position) || !position.sourceKey || position.exercise.kind !== 'catalogSnapshot') return output;
  const revision = await tx.trainer2PlanRevision.findFirst({
    where: { id: revisionId, planId, accountId: principal.accountId },
    select: { document: true, contentHash: true },
  });
  if (!revision || revision.contentHash !== sourceContentHash ||
      integrityHash(canonicalJson(revision.document)) !== sourceContentHash) return output;
  const parsed = savedDraftDocument.safeParse(revision.document);
  if (!parsed.success || !parsed.data.builder) return output;
  const { occurrences, builder } = parsed.data;
  const slot = occurrences.filter(o => o.workoutKey === occurrence.workoutKey);
  const index = slot.findIndex(o => o.id === occurrence.id && o.stageId === occurrence.stageId);
  if (index < 0) return output;
  const deload = (stageId: string) => builder.weeks.find(w => w.stageId === stageId)?.deload;
  output.deload = deload(occurrence.stageId) ?? null;
  if (output.deload !== false) return output;
  if (index === 0) {
    if (output.assignment.version !== 0 || builder.weeks[0]?.stageId !== occurrence.stageId ||
        occurrences.filter(o => o.stageId === occurrence.stageId)
          .flatMap(o => o.positions).filter(p => sameLoggingExercise(p.exercise, position.exercise)).length !== 1) return output;
    const last = await tx.trainer2ExecutionFinish.findFirst({
      where: { accountId: principal.accountId, planId: { not: planId }, finishedAt: { lte: new Date(current.initial.startedAt) } },
      orderBy: [{ finishedAt: 'desc' }, { executionId: 'desc' }],
    });
    if (!last) return output;
    const priorPlan = await tx.trainer2Plan.findFirst({ where: { accountId: principal.accountId, id: last.planId,
      lifecycle: { in: ['Completed', 'ConcludedEarly'] }, currentRevisionId: last.revisionId, tombstonedAt: null } });
    if (!priorPlan) return output;
    const previous = await tx.trainer2PlanRevision.findFirst({
      where: { accountId: principal.accountId, planId: last.planId, id: last.revisionId },
      select: { document: true, contentHash: true },
    });
    if (!previous || integrityHash(canonicalJson(previous.document)) !== previous.contentHash) return output;
    const source = savedDraftDocument.safeParse(previous.document);
    if (!source.success || !source.data.builder) return output;
    const weeks = source.data.builder.weeks;
    const end = source.data.occurrences.find(o => o.id === last.occurrenceId);
    const at = weeks.findIndex(w => w.stageId === end?.stageId);
    if (at < 1) return output;
    const days: string[] = [];
    for (const week of weeks.slice(0, at + 1).reverse()) {
      if (week.deload) {
        if (days.length) break;
        continue;
      }
      const matches = source.data.occurrences.filter(o => o.stageId === week.stageId)
        .flatMap(o => o.positions.filter(p => sameLoggingExercise(p.exercise, position.exercise) && p.role === position.role).map(() => o.id));
      if (matches.length !== 1) break;
      days.push(matches[0]);
      if (days.length === 3) break;
    }
    if (days.length < 2) return output;
    const finished = await tx.trainer2ExecutionFinish.findMany({ where: { accountId: principal.accountId,
      planId: last.planId, revisionId: last.revisionId, occurrenceId: { in: days } } });
    const ids: string[] = [];
    for (const id of days) {
      const row = finished.find(f => f.occurrenceId === id);
      if (!row) break;
      ids.push(row.executionId);
    }
    if (ids.length < 2) return output;
    return collect(ids, previous.contentHash, true);
  }

  const previous = slot.slice(Math.max(0, index - 3), index).reverse();
  const rows = await tx.trainer2Execution.findMany({
    where: { accountId: principal.accountId, planId, revisionId, lifecycle: 'Finished',
      occurrenceId: { in: previous.map(o => o.id) } },
    select: { id: true, occurrenceId: true },
  });
  const ids: string[] = [];
  for (const day of previous) {
    const row = rows.find(r => r.occurrenceId === day.id);
    if (!row || deload(day.stageId) !== false) break;
    ids.push(row.id);
  }
  return collect(ids, sourceContentHash, false);

  async function collect(ids: string[], expectedHash: string, cross: boolean): Promise<CoachingEvidence> {
    if (!current || !position || !('sourceKey' in position)) return output;
    if (cross) output.previousProgram = true;
    for await (const prior of readHistoryExecutions(tx, principal, ids)) {
      if (!prior?.finish || prior.lifecycle !== 'Finished' || prior.initial.sourceContentHash !== expectedHash ||
          Date.parse(prior.finish.finishedAt) > Date.parse(current.initial.startedAt)) break;
      const matches: ReturnType<typeof effectiveOccurrence>['positions'] = effectiveOccurrence(prior).positions.filter(p => cross ?
        sameLoggingExercise(p.exercise, position.exercise) : 'sourceKey' in p && p.sourceKey === position.sourceKey);
      if (matches.length !== 1) break;
      const match: ReturnType<typeof effectiveOccurrence>['positions'][number] = matches[0];
      if (!match || match.role !== position.role || !sameLoggingExercise(match.exercise, position.exercise)) break;
      const owned = prior.initial.positions.find(p => p.sourcePositionId === match.id);
      if (!owned) break;
      const assignment = currentAssignment(prior, owned.id);
      if (cross && assignment.version !== 0) break;
      // Only original target identities count. Session-added sets remain in history.
      const sets = match.targets.flatMap(target => {
        const original = owned.targets.find(t => t.sourceTargetId === target.id);
        if (!original || !target.required || target.classification !== 'working') return [];
        const saved = prior.results.find(r => r.targetId === original.id);
        const valid = saved?.assignment ? canonicalJson(saved.assignment) === canonicalJson(assignment) : assignment.version === 0;
        return [{ target, result: valid ? saved?.result ?? null : null }];
      });
      if (!sets.length) break;
      output.exposures.push({ finishedAt: prior.finish.finishedAt, sets });
      if (sets.some(s => !s.result)) break;
    }
    return output;
  }
}
