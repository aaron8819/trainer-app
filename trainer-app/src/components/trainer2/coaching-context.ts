import type { readTrainingEvidence } from '@/lib/api/trainer2/training-evidence';
import { validateExecutionRead } from '@/lib/trainer2-contracts/execution';
import { trainingEvidence } from '@/lib/engine/trainer2/workout-review';
import { readReflection, studioKey } from './studio-preferences';

export async function coachingContext(account: string, scope: string, ids: string[] | 'latest') {
  const query = new URLSearchParams();
  if (ids === 'latest') query.set('mode', 'latest');
  else ids.forEach(id => query.append('id', id));
  const response = await fetch('/api/trainer2/evidence?' + query, { cache: 'no-store' });
  if (!response.ok) throw new Error('Unavailable');
  const data: Awaited<ReturnType<typeof readTrainingEvidence>> = await response.json();
  if (account !== data.accountId || (ids !== 'latest' && ids.length !== data.rows.length)) throw new Error('Invalid account or scope');
  const rows = await Promise.all(data.rows.map((row, i) =>
    validateExecutionRead(row, account, ids === 'latest' ? row.executionId : ids[i])));
  const details = {
    selection: ids === 'latest' ? 'Latest 20 completed workouts' : 'Selected historical snapshot',
    programs: data.programs, sequence: data.sequence, instructionEpoch: data.instructionEpoch,
    exclusions: data.exclusions, sessions: rows.map(r => ({
      id: r.executionId, planId: r.initial.planId, occurrenceId: r.initial.occurrence.id,
      swaps: r.swaps, feedback: readReflection(studioKey(account, data.epoch, 'reflection:' + r.executionId)),
    })),
  };
  return trainingEvidence(scope, rows, details);
}
