import { z } from 'zod';
import { createDraftCommand, id } from './draft';
import { skipBinding } from './skip-occurrence';

export const concludePlanCommand = createDraftCommand.pick({ schemaVersion: true, actionId: true,
  originatingAccountId: true, deviceId: true, ownershipEpoch: true, dependsOn: true }).extend({
  commandType: z.literal('ConcludePlan'), target: z.object({ planId: id }).strict(),
  expected: skipBinding, intent: z.object({}).strict(),
}).strict();
export type ConcludePlanCommand = z.infer<typeof concludePlanCommand>;
export const concludePlanResponse = z.object({ replayed: z.boolean(), outcomeCursor: z.string().regex(/^[1-9][0-9]*$/),
  outcome: z.discriminatedUnion('status', [
    z.object({ status: z.literal('Accepted'), actionId: id, commandType: z.literal('ConcludePlan'), acceptedSequence: z.string().regex(/^[1-9][0-9]*$/),
      result: z.object({ planId: id, revisionId: id, lifecycle: z.literal('ConcludedEarly') }).strict() }).strict(),
    z.object({ status: z.enum(['Rejected', 'Conflict']), actionId: id, commandType: z.literal('ConcludePlan'), code: z.string().min(1) }).strict(),
  ]),
}).strict();
