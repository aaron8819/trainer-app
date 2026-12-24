import { savedDraftDocument } from '../../trainer2-contracts/draft';
import type { PrismaClient } from "@prisma/client";
import { authorizeAccount, type ServerPrincipal } from "./principal";

/** Account-scoped navigation only; never allocates planning or training state. */
export async function readTrainingHome(
  db: PrismaClient,
  principal: ServerPrincipal,
  view: "entry" | "program" = "program",
) {
  await authorizeAccount(db, principal);
  const where = { accountId: principal.accountId, tombstonedAt: null };
  if (view === "entry") {
    const active = await db.trainer2Plan.findFirst({
      where: { ...where, lifecycle: "Active" },
      select: { id: true },
      orderBy: { id: "asc" },
    });
    if (active) return { activePlanId: active.id, plans: [] };
  }
  const plans = await db.trainer2Plan.findMany({
    where,
    select: { id: true, lifecycle: true, currentRevisionId: true }, orderBy: { id: "asc" },
  });
  // An activation may have committed between the two reads.
  if (view === "entry") {
    const active = plans.find(plan => plan.lifecycle === "Active");
    if (active) return { activePlanId: active.id, plans: [] };
  }
  const revisions = plans.length ? await db.trainer2PlanRevision.findMany({
    where: { accountId: principal.accountId, OR: plans.map(plan => ({
      planId: plan.id, id: plan.currentRevisionId,
    })) },
    select: { id: true, planId: true, document: true, createdAt: true },
  }) : [];
  const previous = plans.filter(p => ['Active', 'Completed', 'ConcludedEarly'].includes(p.lifecycle)).map(p => p.id);
  const workouts = previous.length ? await db.trainer2Execution.findMany({
    where: { accountId: principal.accountId, lifecycle: 'Finished', planId: { in: previous } },
    select: { id: true, planId: true, occurrenceId: true, startedAt: true }, orderBy: [{ startedAt: 'desc' }, { id: 'asc' }],
  }) : [];
  // Navigation labels only. Opening a plan still uses the canonical validated read.
  return { plans: plans.map(plan => {
    const revision = revisions.find(row => row.id === plan.currentRevisionId && row.planId === plan.id);
    const document = revision?.document;
    const name = document && typeof document === 'object' && !Array.isArray(document) &&
      typeof document.name === 'string' && document.name.trim() ? document.name : 'Saved program';
    const rows = workouts.filter(w => w.planId === plan.id);
    const parsed = rows.length ? savedDraftDocument.safeParse(document) : null;
    const stages = new Map(parsed?.success ? parsed.data.occurrences.map(o => [o.id, parsed.data.stages.findIndex(s => s.id === o.stageId)]) : []);
    const sessions = rows.map(w => {
      const index = stages.get(w.occurrenceId) ?? -1;
      return { id: w.id, planId: plan.id, date: w.startedAt.toISOString(), week: index < 0 ? 'Unassigned' : 'Week ' + (index + 1) };
    });
    return { ...(sessions.length ? { sessions } : {}), id: plan.id, lifecycle: plan.lifecycle, name,
      savedAt: revision?.createdAt.toISOString() ?? null };
  }) };
}
