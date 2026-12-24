import type { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { authorizeAccount, type ServerPrincipal } from './principal';
import { readHistoryExecutions } from './execution';
import { readInstructions } from './instructions';
import { readSavedDocument } from '../../engine/trainer2/planning';
import { amendedOccurrence } from '../../engine/trainer2/plan-exercise-amendment';
import { amendmentContent } from '../../trainer2-contracts/plan-exercise-amendment';
import { canonicalJson, integrityHash } from './integrity';
import type { ExecutionRead } from '../../trainer2-contracts/execution';

export const selection = z.union([z.literal('latest'), z.strictObject({ planId: z.uuid() }), z.array(z.uuid()).max(20)]);

export function readTrainingEvidence(db: PrismaClient, principal: ServerPrincipal, requested: z.infer<typeof selection>) {
  return db.$transaction(async tx => {
    await tx.$executeRaw`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY`;
    await authorizeAccount(tx, principal);
    const { accountId } = principal;
    const instructions = await readInstructions(tx, accountId);
    const state = await tx.trainer2AccountTrainingState.findUnique({ where: { accountId } });
    const ids = requested === 'latest' ? (await tx.trainer2Execution.findMany({
      where: { accountId, lifecycle: 'Finished' }, orderBy: [{ startedAt: 'desc' }, { id: 'asc' }],
      select: { id: true }, take: 20,
    })).reverse().map(row => row.id) : Array.isArray(requested) ? requested : [];
    const rows: ExecutionRead[] = [];
    for (let i = 0; i < ids.length; i += 5) {
      for await (const row of readHistoryExecutions(tx, principal, ids.slice(i, i + 5))) {
        if (row?.lifecycle !== 'Finished') throw new Error('Missing finished session');
        rows.push(row);
      }
    }
    const plans = await tx.trainer2Plan.findMany({
      where: { accountId, tombstonedAt: null, OR: [
        { id: { in: requested !== 'latest' && !Array.isArray(requested) ? [requested.planId] : rows.map(r => r.initial.planId) }, lifecycle: { in: ['Active', 'Completed', 'ConcludedEarly'] } },
        ...(requested === 'latest' ? [{ lifecycle: 'Active' }] : []),
      ] }, select: { id: true, lifecycle: true, currentRevisionId: true }, orderBy: { id: 'asc' },
    });
    if (rows.some(row => !plans.some(p => p.id === row.initial.planId && p.currentRevisionId === row.initial.revisionId)))
      throw new Error('Invalid program binding');
    const where = { accountId, planId: { in: plans.map(p => p.id) } };
    const originals = await tx.trainer2PlanRevision.findMany({
      where: { ...where, id: { in: plans.map(p => p.currentRevisionId) } },
      select: { id: true, document: true, contentHash: true, planId: true },
    });
    const edits = await tx.trainer2PlanExerciseAmendment.findMany({ where, orderBy: { version: 'asc' } });
    const skips = await tx.trainer2OccurrenceSkip.findMany({ where, select: { occurrenceId: true } });
    const attempts = await tx.trainer2Execution.findMany({ where: { ...where, lifecycle: { not: 'Discarded' } },
      select: { id: true, occurrenceId: true, lifecycle: true } });
    const programs = plans.map(plan => {
      const revision = originals.find(r => r.planId === plan.id && r.id === plan.currentRevisionId);
      if (!revision || integrityHash(canonicalJson(revision.document)) !== revision.contentHash) throw new Error('Invalid revision');
      const doc = readSavedDocument(revision.document);
      const amendments = edits.filter(e => e.planId === plan.id).map((e, i) => {
        const content = amendmentContent.parse(e.content);
        if (e.version !== i + 1 || e.revisionId !== revision.id || canonicalJson(content) !== e.canonicalContent ||
            integrityHash(e.canonicalContent) !== e.contentHash) throw new Error('Invalid amendment');
        return content;
      });
      return { ...plan, name: doc.name, amendments, schedule: doc.occurrences.map(o => {
        const attempt = attempts.find(a => a.occurrenceId === o.id);
        const status = attempt?.lifecycle ?? (skips.some(s => s.occurrenceId === o.id) ? 'Skipped' :
          plan.lifecycle === 'Active' ? 'Pending' : 'Unperformed');
        return { id: o.id, name: o.name, status, executionId: attempt?.id,
          deload: doc.builder?.weeks.find(w => w.stageId === o.stageId)?.deload ?? null,
          original: o.positions, effective: amendedOccurrence(o, amendments).positions };
      }) };
    });
    const now = Date.now();
    const exclusions = instructions.document.restrictions.filter(r => !r.planId && !r.cleared &&
      Date.parse(r.from) <= now && (!r.until || Date.parse(r.until) > now)).map(r => r.catalogId);
    return { accountId, rows, programs, exclusions, instructionEpoch: instructions.epoch,
      epoch: state?.ownershipEpoch ?? 0, sequence: requested === 'latest' ? String(state?.acceptedSequence ?? 0) : null };
  }, { timeout: 20000 });
}
