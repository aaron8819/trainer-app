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
  if (output.deload !== false || index === 0) return output;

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
  for await (const prior of readHistoryExecutions(tx, principal, ids)) {
    if (!prior?.finish || prior.lifecycle !== 'Finished' || prior.initial.sourceContentHash !== sourceContentHash ||
        Date.parse(prior.finish.finishedAt) > Date.parse(current.initial.startedAt)) break;
    const match: typeof position | undefined = effectiveOccurrence(prior).positions.find(p => 'sourceKey' in p && p.sourceKey === position.sourceKey);
    if (!match || match.role !== position.role || !sameLoggingExercise(match.exercise, position.exercise)) break;
    const owned = prior.initial.positions.find(p => p.sourcePositionId === match.id);
    if (!owned) break;
    const assignment = currentAssignment(prior, owned.id);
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
