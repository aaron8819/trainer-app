import type { Prisma } from '@prisma/client';
import { savedDraftDocument } from '../../trainer2-contracts/draft';
import { canonicalJson, integrityHash } from './integrity';
import type { ExecutionRead } from '../../trainer2-contracts/execution';
import type { ServerPrincipal } from './principal';

export async function markDeloads(tx: Prisma.TransactionClient, principal: ServerPrincipal,
  matched: { initial: ExecutionRead['initial']; session: { deload: boolean | null } }[]) {
  if (!matched.length) return;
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
}
