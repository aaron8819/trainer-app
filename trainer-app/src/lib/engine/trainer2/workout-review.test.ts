import { expect, it } from 'vitest';
import type { ExecutionRead } from '../../trainer2-contracts/execution';
import { createHypertrophyPlan } from './plan-builder';
import { trainingEvidence, parseReview, reviewRequest, workoutEvidence } from './workout-review';

function fixture() {
  const occurrence = createHypertrophyPlan().occurrences[0];
  const position = occurrence.positions[0];
  occurrence.positions = [position];
  return {
    lifecycle: 'Finished', executionId: 'workout', finish: { finishedAt: '2026-10-01T13:00:00Z' },
    initial: { stage: { name: 'Week 1' }, planId: 'block', accountId: 'private-user', revisionId: 'revision', occurrence,
      startedAt: '2026-10-01T12:00:00Z', instructions: { secret: 'private-note' },
      positions: [{ id: 'p', sourcePositionId: position.id,
        targets: position.targets.map((t, i) => ({ id: 'set-' + i, sourceTargetId: t.id })) }] },
    results: position.targets.map((_, i) => ({ targetId: 'set-' + i, version: 1,
      result: { reps: { basis: 'total', value: 8 }, measurement: null,
        rir: String(i), rirSource: [undefined, 'inherited', 'reported'][i] } })),
  } as unknown as ExecutionRead;
}

it('exports only the completed workout and calculates effort from reports', () => {
  const evidence = workoutEvidence(fixture());
  expect(evidence).toMatchObject({ elapsedSecondsIncludingBreaks: 3600, loggedSets: 3,
    reportedEffortSets: 1, averageReportedRir: 2 });
  expect(evidence.positions[0].sets.every(s => !s.added)).toBe(true);
  const request = reviewRequest(evidence);
  expect(request).not.toContain('private-');
  expect(request).toContain('unknown');
  expect(request).toContain('inherited');
});

it('accepts cited observations and rejects actions, unknown references and stale corrections', () => {
  const execution = fixture();
  const evidence = workoutEvidence(execution);
  const finding = { observation: 'Eight reps', interpretation: 'Within range', uncertainty: 'One session',
    recommendation: 'Review next time', setIds: ['set-1'] };
  const review = { version: 1, context: evidence.context, findings: [finding] };
  const raw = JSON.stringify(review);
  expect(parseReview(evidence, raw)).toEqual(review);
  for (const invalid of [{ version: 2 }, { action: 'Activate' }, { findings: [{ ...finding, setIds: ['unknown'] }] }])
    expect(() => parseReview(evidence, JSON.stringify({ ...review, ...invalid }))).toThrow();
  execution.results[0].version++;
  expect(() => parseReview(workoutEvidence(execution), raw)).toThrow();
});

it('keeps program boundaries, isolates accounts and invalidates stale history', async () => {
  const a = fixture(), b = fixture();
  b.executionId = 'second';
  b.initial.planId = 'another';
  const history = await trainingEvidence('history', [a, b]);
  expect(history.positions.map(p => p.program)).toEqual([1, 2]);
  expect(reviewRequest(history)).not.toContain('private-');
  b.results[0].version++;
  expect((await trainingEvidence('history', [a, b])).context).not.toEqual(history.context);
  b.initial.accountId = 'other';
  await expect(trainingEvidence('history', [a, b])).rejects.toThrow();
  await expect(trainingEvidence('history', [a, a])).rejects.toThrow();
});

it.each(['Training history', 'Week 1', 'End of block'])('imports cited %s feedback only for the reviewed evidence', async scope => {
  const first = fixture();
  const second = fixture();
  second.executionId = 'next';
  second.initial.planId = 'replacement';
  second.initial.startedAt = '2026-10-02T12:00:00Z';
  second.initial.positions[0].targets.forEach((t, i) => {
    t.id = 'later-' + i;
    second.results[i].targetId = t.id;
  });
  const evidence = await trainingEvidence(scope, [first, second]);
  const answer = { context: evidence.context, version: 1, findings: [{
    observation: 'Both performed sets recorded eight reps.',
    interpretation: 'Repetitions were stable across sessions.',
    uncertainty: 'Missing load prevents a strength comparison.',
    recommendation: 'Record the load before adjusting the next block.',
    setIds: ['set-2', 'later-2'],
  }] };
  const raw = JSON.stringify(answer);
  expect(parseReview(evidence, raw)).toEqual(answer);
  for (const invalid of ['{', JSON.stringify({ ...answer, version: 9 }), JSON.stringify({ ...answer, activate: true })])
    expect(() => parseReview(evidence, invalid)).toThrow();
  first.results[2].version++;
  await expect(trainingEvidence(scope, [first, second]).then(current => parseReview(current, raw))).rejects.toThrow();
});
