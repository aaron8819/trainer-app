import { AdmissionInfrastructureError, infrastructureReason } from './admission-diagnostics';
import { previewExerciseSwap, swapExercise } from './exercise-swap';
import { skipSet } from './skip-set';
import { readExecutionWithPrevious } from './previous-performance';
import { readCoachingEvidence } from './coaching';
import { readExerciseHistory } from './exercise-history';
import { skipOccurrence } from './skip-occurrence';
import { discardEmptyExecution } from './discard-execution';
import { finishExecution } from './workout-finish';
import { saveSetResult, correctHistoricalSetResult } from './set-results';
import { ZodError } from 'zod';
import { id } from '../../trainer2-contracts/draft';
import { requestContext } from './access';
import { assertSessionMutationOrigin } from './authentication';
import { DraftAccessError } from './principal';
import { ActionCollision, CommandFailure } from './command';
import { InvalidStartSnapshot, readExecution, readNextWorkout, startOccurrence } from './execution';
import { addSet } from './add-set';
import { addExercise } from './add-exercise';
import { concludePlan } from './conclude-plan';
import { advanceWeek } from './advance-week';
import { amendPendingExercise, previewPendingExerciseAmendment } from './plan-exercise-amendment';

export async function executionHttp(request: Request, operation: 'ConcludePlan' | 'AmendPendingExercise' | 'PreviewPendingExerciseAmendment' | 'AdvanceWeek' | 'AddExercise' | 'AddSet' | 'SwapExercise' | 'PreviewExerciseSwap' | 'SkipSet' | 'SkipOccurrence' | 'DiscardEmptyExecution' | 'CorrectHistoricalSetResult' | 'FinishExecution' | 'StartOccurrence' | 'SaveSetResult' | 'ReadExecution' | 'ReadNext' | 'ReadExerciseHistory', target?: string) {
  const started = Date.now();
  let stage = 'admission';
  const json = (body: unknown, status: number) => Response.json(body, { status,
    headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie, Authorization' } });
  try {
    if ((operation === 'PreviewExerciseSwap' || operation === 'PreviewPendingExerciseAmendment')) assertSessionMutationOrigin(request);
    const purpose = operation === 'ConcludePlan' || operation === 'AmendPendingExercise' || operation === 'AdvanceWeek' || operation === 'AddExercise' || operation === 'AddSet' || operation === 'SwapExercise' || operation === 'SkipSet' || operation === 'SkipOccurrence' || operation === 'DiscardEmptyExecution' || operation === 'CorrectHistoricalSetResult' || operation === 'StartOccurrence' || operation === 'SaveSetResult' || operation === 'FinishExecution' ? 'write' : 'read';
    const insights = process.env.NEXT_PUBLIC_TRAINER_STUDIO === '1' && operation === 'ReadExecution' &&
      new URL(request.url).searchParams.get('view') === 'insights';
    const { db, principal } = insights || (operation === 'PreviewExerciseSwap' || operation === 'PreviewPendingExerciseAmendment') || operation === 'ReadExerciseHistory' ? await requestContext(request, purpose, false) : await requestContext(request, purpose);
    stage = 'transaction';
    if (operation === 'ReadExecution' || operation === 'ReadNext' || operation === 'ReadExerciseHistory') {
      const key = id.parse(target);
      const result = await db.$transaction(async tx => {
        await tx.$executeRaw`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY`;
        if (operation === 'ReadExerciseHistory') {
          const params = new URL(request.url).searchParams;
          const positionId = id.parse(params.get('positionId'));
          if (process.env.NEXT_PUBLIC_TRAINER_STUDIO === '1' && params.get('view') === 'coach') return readCoachingEvidence(tx, principal, key, positionId);
          return readExerciseHistory(tx, principal, key, positionId, params.has('cursor') ? id.parse(params.get('cursor')) : undefined,
            params.get('view') === 'assigned' ? 'assigned' : undefined);
        }
        // The logger already owns assignment-bound hints. Reconfirm the entire current
        // execution (including corrections) without scanning past workouts on every save.
        if (operation === 'ReadExecution' && new URL(request.url).searchParams.get('view') === 'results')
          return readExecution(tx, principal, key);
        if (insights) {
          const execution = await readExecution(tx, principal, key);
          return execution?.lifecycle === 'Finished' ? execution : null;
        }
        return operation === 'ReadExecution' ? readExecutionWithPrevious(tx, principal, key) : readNextWorkout(tx, principal, key);
      });
      return json(result ?? { error: 'NOT_FOUND' }, result ? 200 : 404);
    }
    const text = await request.text();
    if (text.length > (operation === 'FinishExecution' || operation === 'DiscardEmptyExecution' || operation === 'AmendPendingExercise' || operation === 'PreviewPendingExerciseAmendment' ? 2000000 : 10000)) return json({ error: 'COMMAND_TOO_LARGE' }, 413);
    if ((operation === 'PreviewExerciseSwap' || operation === 'PreviewPendingExerciseAmendment')) {
      const value = await db.$transaction(async tx => {
        await tx.$executeRaw`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY`;
        return (operation === 'PreviewPendingExerciseAmendment' ? previewPendingExerciseAmendment : previewExerciseSwap)(tx, principal, JSON.parse(text));
      });
      return json(value, 200);
    }
    const result = await (operation === 'ConcludePlan' ? concludePlan : operation === 'AmendPendingExercise' ? amendPendingExercise : operation === 'AdvanceWeek' ? advanceWeek : operation === 'AddExercise' ? addExercise : operation === 'AddSet' ? addSet : operation === 'SwapExercise' ? swapExercise : operation === 'SkipSet' ? skipSet : operation === 'SkipOccurrence' ? skipOccurrence : operation === 'DiscardEmptyExecution' ? discardEmptyExecution : operation === 'CorrectHistoricalSetResult' ? correctHistoricalSetResult : operation === 'FinishExecution' ? finishExecution : operation === 'SaveSetResult' ? saveSetResult : startOccurrence)(db, principal, JSON.parse(text));
    return json(result, result.outcome.status === 'Accepted' ? 200 : result.outcome.status === 'Conflict' ? 409 : 422);
  } catch (error) {
    if (error instanceof DraftAccessError) return json({ error: error.message }, 403);
    if (error instanceof ActionCollision) return json({ error: 'ACTION_ID_COLLISION' }, 409);
    if (error instanceof InvalidStartSnapshot) return json({ error: 'INVALID_START_SNAPSHOT' }, 422);
    if (error instanceof CommandFailure) return json({ error: error.code }, error.code === 'NOT_FOUND' ? 404 : 409);
    if (error instanceof ZodError || error instanceof SyntaxError) return json({ error: 'INVALID_COMMAND' }, 400);
    // Never log the exception text, request envelope or connection configuration.
    const failure = error as { code?: unknown; name?: unknown; cause?: { code?: unknown } } | null;
    const safeCode = (value: unknown) => typeof value === 'string' && /^[A-Z0-9_]{1,40}$/.test(value) ? value : undefined;
    console.error('trainer2_execution_failed', { operation, stage, elapsedMs: Date.now() - started,
      code: safeCode(failure?.code), causeCode: safeCode(failure?.cause?.code),
      ...(error instanceof AdmissionInfrastructureError ? { admissionPhase: error.phase, infrastructureReason: infrastructureReason(error.cause) } : {}),
      errorType: typeof failure?.name === 'string' && /^[A-Za-z]{1,60}$/.test(failure.name) ? failure.name : 'Unknown' });
    return json({ error: 'EXECUTION_TRANSACTION_FAILED', retry: 'Retry the same action envelope' }, 503);
  }
}
