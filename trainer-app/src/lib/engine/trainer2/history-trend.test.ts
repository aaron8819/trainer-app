import { expect, it } from 'vitest';
import type { ExerciseHistoryRead } from '@/lib/trainer2-contracts/exercise-history';
import { historyTrend } from './history-trend';

function session(reps: number, value = '100'): ExerciseHistoryRead['sessions'][number] {
  return { executionId: 'prior', workoutName: 'Pull', finishedAt: '2026-12-01T00:00:00Z', deload: false,
    sets: [{ number: 1, result: { reps: { value: reps, basis: 'total' }, rirSource: 'reported' as const, rir: '2',
      measurement: { kind: 'externalLoad', convention: 'barbellTotal', unit: 'lb', value, zeroMeaning: 'notAllowed' } } }] };
}
it('reads newest first and presents the trend chronologically', () => {
  expect(historyTrend([session(9), session(8)])).toMatchObject({ label: 'More reps or reserve', detail: '+1 rep · same effort' });
  expect(historyTrend([session(7), session(8), session(9)])?.label).toBe('Lower rep counts');
});
it('stops at an incomparable result without jumping to an older match', () => {
  const missing = session(8);
  missing.sets[0].result.rir = null;
  const different = session(8);
  different.sets[0].result.reps!.basis = 'perSide';
  for (const prior of [missing, different, session(8, '95'), { ...session(8), deload: true }, { ...session(8), deload: null }])
    expect(historyTrend([session(9), prior, session(8)])).toBeNull();
});

it.each([undefined, 'inherited'] as const)('does not infer observed effort from %s provenance', source => {
  const prior = session(8);
  prior.sets[0].result.rirSource = source;
  expect(historyTrend([session(9), prior])).toBeNull();
});
