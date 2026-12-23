import type { PrismaClient } from '@prisma/client';
import { concludePlanCommand } from '../../trainer2-contracts/conclude-plan';
import { acceptCommand, CommandFailure } from './command';
import { activeSource } from './execution';
import type { ServerPrincipal } from './principal';

export async function concludePlan(db: PrismaClient, principal: ServerPrincipal, input: unknown) {
  const command = concludePlanCommand.parse(input);
  return acceptCommand(db, principal, input, command, async tx => {
    const { plan, revision } = await activeSource(tx, principal.accountId, command.target.planId);
    const state = await tx.trainer2AccountTrainingState.findUniqueOrThrow({ where: { accountId: principal.accountId } });
    if (revision.id !== command.expected.planRevisionId || state.acceptedSequence.toString() !== command.expected.acceptedSequence)
      throw new CommandFailure('STALE_PLAN_BINDING', true);
    if (await tx.trainer2Execution.findFirst({ where: { accountId: principal.accountId, lifecycle: 'Open' } }))
      throw new CommandFailure('OPEN_EXECUTION_CONFLICT', true);
    await tx.trainer2Plan.update({ where: { id: plan.id }, data: { lifecycle: 'ConcludedEarly', conclusionActionId: command.actionId } });
    return { planId: plan.id, revisionId: revision.id, lifecycle: 'ConcludedEarly' };
  });
}
