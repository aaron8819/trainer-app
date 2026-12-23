import { describe, expect, it } from 'vitest';
import { createHypertrophyPlan } from './plan-builder';
import { orderedWorkoutGroups } from './ordered-workouts';
import { assessPair, blockFindings, blockTimeline, summarizeSession, weekVolume } from './block-insights';
import type { ExecutionRead } from '../../trainer2-contracts/execution';

const groups = orderedWorkoutGroups(createHypertrophyPlan());
function session(week: number, reps = 8) {
  const occurrence = structuredClone(groups[week].workouts[0].occurrence);
  const position = occurrence.positions[0];
  occurrence.positions = [position];
  if (position.exercise.kind !== 'catalogSnapshot') throw new Error('Expected squat');
  const zeroMeaning = position.exercise.catalogFacts?.externalZeroMeaning ?? 'validZero';
  return summarizeSession({
    executionId: 'execution-' + week, finish: { finishedAt: new Date(week * 86_400_000).toISOString() },
    initial: { occurrence, positions: [{ id: 'p', sourcePositionId: position.id,
      targets: position.targets.map((t, i) => ({ id: 't' + i, sourceTargetId: t.id })) }] },
    results: position.targets.map((t, i) => ({ targetId: 't' + i, version: 2,
      result: { reps: { basis: t.reps.basis, value: reps }, rirSource: 'reported' as const, rir: '3',
        measurement: { kind: 'externalLoad', convention: 'barbellTotal', zeroMeaning, value: '135', unit: 'lb' } } })),
  } as unknown as ExecutionRead);
}

describe('block insights', () => {
  it('uses corrected results for direct work and includes the entire weekly prescription', () => {
    const first = session(0);
    const rows = weekVolume(groups[0], new Map([[first.id, first]]));
    expect(rows.reduce((n, [, row]) => n + row.logged, 0)).toBe(3);
    expect(rows.reduce((n, [, row]) => n + row.planned, 0)).toBeGreaterThan(3);
    const blank = session(0, 0);
    expect(weekVolume(groups[0], new Map([[blank.id, blank]])).every(([, row]) => !row.logged)).toBe(true);
  });
  it('compares adjacent matching working weeks without crossing a skip or a deload', () => {
    const from = (...indices: number[]) => blockFindings(blockTimeline(groups, new Map(indices.map(i => {
      const result = session(i, 8 + i);
      return [result.id, result];
    }))));
    expect(from(0, 1)).toMatchObject([{ week: 2, advice: expect.stringContaining('+3 total reps') }]);
    expect(from(0, 2)).toEqual([]);
    expect(from(0, 1, 3)).toEqual([]);
    expect(from(3, 4)).toEqual([]);
  });
  it('bars show matched reps only, newest first and never compare different loads', () => {
    const previous = session(0);
    const current = session(1, 9);
    const map = new Map([[previous.id, previous], [current.id, current]]);
    const rows = blockTimeline(groups, map);
    expect(rows[0].lifts[0].reps).toEqual([24, 27]);
    expect(rows[1].lifts[0].reps).toBeNull();
    const measurement = current.lifts[0].sets[0].result!.measurement!;
    if ('value' in measurement) measurement.value = '145';
    expect(blockTimeline(groups, map)[0].lifts[0]).toMatchObject({ reps: null, reason: 'Load changed' });
  });
  it('excludes changed loading, prescription, role and absent results', () => {
    const previous = session(0).lifts[0];
    const lift = session(1).lifts[0];
    const set = lift.sets[0];
    expect(assessPair(lift, previous)).toContain('Matched reps');
    expect(assessPair({ ...lift, position: { ...lift.position, role: 'Accessory' } }, previous)).toBeNull();
    expect(assessPair({ ...lift, sets: lift.sets.slice(1) }, previous)).toBeNull();
    const result = set.result!;
    if (result.measurement?.kind !== 'externalLoad') throw new Error('Expected external load');
    result.measurement.unit = 'kg';
    expect(assessPair(lift, previous)).toBeNull();
    result.measurement.unit = 'lb';
    set.target.reps.min++;
    expect(assessPair(lift, previous)).toBeNull();
    set.target.reps.min--;
    result.rir = null;
    expect(assessPair(lift, previous)).toBeNull();
  });
});
