import type { PrismaClient } from '@prisma/client';
import { authorizeAccount, type ServerPrincipal } from './principal';
import { canonicalJson, integrityHash } from './integrity';

// Training records only. Never enumerate the database, sessions or submitted requests.
export async function trainingExport(db: PrismaClient, principal: ServerPrincipal) {
  return db.$transaction(async tx => {
    await tx.$executeRaw`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY`;
    await authorizeAccount(tx, principal);
    const where = { accountId: principal.accountId };
    const records = {
      plans: await tx.trainer2Plan.findMany({ where, select: { id: true, accountId: true, currentRevisionId: true, lifecycle: true, currentWeekIndex: true, initialApprovedRevisionId: true, conclusionActionId: true, tombstonedAt: true }, orderBy: { id: 'asc' } }),
      revisions: await tx.trainer2PlanRevision.findMany({ where, orderBy: { id: 'asc' } }),
      instructions: await tx.trainer2InstructionRevision.findMany({ where, orderBy: { epoch: 'asc' } }),
      decisions: await tx.trainer2PlanDecision.findMany({ where, orderBy: { id: 'asc' } }),
      amendments: await tx.trainer2PlanExerciseAmendment.findMany({ where, orderBy: { actionId: 'asc' } }),
      advances: await tx.trainer2WeekAdvance.findMany({ where, orderBy: { actionId: 'asc' } }),
      skippedWorkouts: await tx.trainer2OccurrenceSkip.findMany({ where, orderBy: { actionId: 'asc' } }),
      executions: await tx.trainer2Execution.findMany({ where, orderBy: { id: 'asc' } }),
      swaps: await tx.trainer2ExerciseSwap.findMany({ where, orderBy: { actionId: 'asc' } }),
      addedExercises: await tx.trainer2ExerciseAddition.findMany({ where, orderBy: { actionId: 'asc' } }),
      addedSets: await tx.trainer2SetAddition.findMany({ where, orderBy: { actionId: 'asc' } }),
      skippedSets: await tx.trainer2SetSkip.findMany({ where, orderBy: { actionId: 'asc' } }),
      results: await tx.trainer2SetResultRevision.findMany({ where, orderBy: [{ performedSetId: 'asc' }, { version: 'asc' }] }),
      finishes: await tx.trainer2ExecutionFinish.findMany({ where, orderBy: { actionId: 'asc' } }),
      discards: await tx.trainer2ExecutionDiscard.findMany({ where, orderBy: { actionId: 'asc' } }),
    };
    const counts = Object.fromEntries(Object.entries(records).map(([name, rows]) => [name, rows.length]));
    const data = JSON.parse(JSON.stringify(records, (_, v) => typeof v === 'bigint' ? v.toString() : v));
    return { format: 'trainer2-training', version: 1, exportedAt: new Date().toISOString(),
      excludes: ['legacy tables', 'authentication', 'command journal', 'device-local preferences, drafts and reviews'],
      counts, recordsSha256: integrityHash(canonicalJson(data)), records: data };
  }, { timeout: 30000 });
}
