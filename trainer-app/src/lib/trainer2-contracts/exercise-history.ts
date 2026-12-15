import { z } from 'zod';
import { assignmentBinding } from './exercise-swap';
import { id } from './draft';
import { performedResult } from './set-results';

export const exerciseHistoryRead = z.object({ executionId: id, positionId: id, limited: z.boolean(), nextCursor: id.nullable(), sessions: z.array(z.object({
  executionId: id, workoutName: z.string(), finishedAt: z.iso.datetime(), deload: z.boolean().nullable(),
  sets: z.array(z.object({ number: z.int().positive(), result: performedResult }).strict()).min(1),
}).strict()).max(5) }).strict();
export const assignedExerciseHistory = exerciseHistoryRead.extend({ assignment: assignmentBinding });
export type AssignedExerciseHistory = z.infer<typeof assignedExerciseHistory>;
export type ExerciseHistoryRead = z.infer<typeof exerciseHistoryRead>;
