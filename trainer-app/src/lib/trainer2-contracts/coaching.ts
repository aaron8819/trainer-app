import { z } from 'zod';
import { id, target } from './draft';
import { assignmentBinding } from './exercise-swap';
import { performedResult } from './set-results';

export const coachingEvidence = z.object({
  executionId: id,
  assignment: assignmentBinding,
  previousProgram: z.literal(true).optional(),
  deload: z.boolean().nullable(),
  // Newest first, stopping before the first missing or incompatible occurrence.
  exposures: z.array(z.object({
    finishedAt: z.iso.datetime(),
    sets: z.array(z.object({
      target,
      result: performedResult.nullable(),
    }).strict()).min(1).max(100),
  }).strict()).max(3),
}).strict();
export type CoachingEvidence = z.infer<typeof coachingEvidence>;
