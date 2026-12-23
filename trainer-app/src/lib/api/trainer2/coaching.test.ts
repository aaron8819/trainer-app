import { randomUUID } from 'node:crypto';
import { expect, it, vi } from 'vitest';
import type { Prisma } from '@prisma/client';
import { createHypertrophyPlan } from '../../engine/trainer2/plan-builder';
import { coachingGoal } from '../../engine/trainer2/coaching';
import { coachingEvidence } from '../../trainer2-contracts/coaching';
import type { ExecutionRead } from '../../trainer2-contracts/execution';
import type { PerformedResult } from '../../trainer2-contracts/set-results';
import { canonicalJson, integrityHash } from './integrity';
import { readCoachingEvidence } from './coaching';

const read = vi.hoisted(() => vi.fn());
vi.mock('./execution', () => ({
  readExecution: read,
  async *readHistoryExecutions(tx: unknown, principal: unknown, ids: string[]) {
    for (const id of ids) yield await read(tx, principal, id);
  },
}));

async function fixture(gap = false, previousProgram = false) {
  const doc = createHypertrophyPlan();
  const hash = integrityHash(canonicalJson(doc));
  const principal = { accountId: 'owner', sessionId: randomUUID() };
  const planId = randomUUID(), revisionId = randomUUID();
  const workouts = [0, 4, 8].map((index, week) => {
    const occurrence = structuredClone(doc.occurrences[index]);
    const p = occurrence.positions[0];
    if (p.exercise.kind !== 'catalogSnapshot') throw new Error('Expected catalog lift');
    p.exercise.loadKind = 'externalLoad';
    p.exercise.convention = 'barbellTotal';
    p.exercise.catalogFacts = undefined;
    const targets = p.targets.slice(0, 2).map(t => ({ id: randomUUID(), sourceTargetId: t.id }));
    p.targets = p.targets.slice(0, 2).map(t => ({ ...t, required: true, classification: 'working',
      reps: { min: 8, max: 12, basis: 'total' }, rir: '2', measurement: null }));
    const result: PerformedResult = { reps: { value: 12, basis: 'total' }, rirSource: 'reported' as const, rir: '2',
      measurement: { kind: 'externalLoad', convention: 'barbellTotal', unit: 'lb', zeroMeaning: 'validZero', value: '100' } };
    return { executionId: randomUUID(), lifecycle: week === 2 ? 'Open' : 'Finished', contentHash: hash,
      finish: week === 2 ? null : { finishedAt: new Date(2026, 0, week * 7 + 2).toISOString() },
      initial: { planId, revisionId, sourceContentHash: hash, occurrence, startedAt: new Date(2026, 0, week * 7 + 1).toISOString(),
        positions: [{ id: randomUUID(), sourcePositionId: p.id, targets }] },
      results: week === 2 ? [] : targets.map(t => ({ targetId: t.id, result: structuredClone(result) })),
    } as unknown as ExecutionRead;
  });
  const current = workouts[2];
  if (previousProgram) {
    current.initial.planId = randomUUID();
    current.initial.revisionId = randomUUID();
    current.initial.occurrence.id = doc.occurrences[0].id;
    current.initial.occurrence.stageId = doc.stages[0].id;
    current.initial.occurrence.positions[0].sourceKey = randomUUID();
  }
  read.mockReset().mockImplementation((_tx, _owner, id) => workouts.find(w => w.executionId === id));
  const findMany = vi.fn().mockResolvedValue(workouts.slice(0, gap ? 1 : 2)
    .map(w => ({ id: w.executionId, occurrenceId: w.initial.occurrence.id })));
  const finishes = workouts.slice(0, gap ? 1 : 2).map(w => ({ planId, revisionId, occurrenceId: w.initial.occurrence.id, executionId: w.executionId }));
  const tx = { trainer2Plan: { findFirst: async () => ({ id: planId }) },
    trainer2ExecutionFinish: { findFirst: async () => ({ ...finishes[0], occurrenceId: doc.occurrences[4].id }), findMany: async () => finishes },
    trainer2PlanRevision: { findFirst: async () => ({ document: doc, contentHash: hash }) },
    trainer2Execution: { findMany } } as unknown as Prisma.TransactionClient;
  const response = await readCoachingEvidence(tx, principal, current.executionId, current.initial.positions[0].id);
  if (!previousProgram) expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ accountId: 'owner', planId, revisionId }) }));
  const evidence = coachingEvidence.parse(response);
  return { current, evidence, goal: () => coachingGoal(current, evidence, 5) };
}

it('checks adjacent finished slots and an explicit increment before suggesting more weight', async () => {
  const { current, evidence, goal } = await fixture();
  expect(goal()?.load).toMatchObject({ value: '105' });
  expect(goal()?.increment).toBe('applied');
  expect(coachingGoal(current, evidence)?.increment).toBe('choose');
  expect(coachingGoal(current, evidence)?.title).toBe('Repeat the load');
  evidence.exposures[0].sets[1].result = null;
  expect(goal()?.title).toBe('Set a baseline');
  expect(current.results).toEqual([]);
});
it('does not bridge a missing workout or a changed assignment', async () => {
  const { evidence, goal } = await fixture(true);
  expect(evidence.exposures).toEqual([]);
  expect(goal()?.title).toBe('Set a baseline');
  evidence.assignment.contentHash = 'a'.repeat(64);
  expect(goal()).toBeNull();
});
it('honors deloads, unknown effort, changed targets and mixed loads', async () => {
  const { evidence, goal } = await fixture();
  const set = evidence.exposures[0].sets[0];
  evidence.deload = true;
  expect(goal()?.title).toBe('Deload');
  evidence.deload = false;
  delete set.result!.rirSource;
  expect(goal()?.title).toBe('Set a baseline');
  set.result!.rirSource = 'inherited';
  expect(goal()?.title).toBe('Set a baseline');
  set.result!.rirSource = 'reported';
  set.result!.rir = null;
  expect(goal()?.title).toBe('Set a baseline');
  set.result!.rir = '1';
  expect(goal()?.increment).toBe('none');
  expect(goal()?.title).toBe('Repeat the load');
  set.result!.rir = '2';
  set.target.reps.max++;
  expect(goal()?.title).toBe('Set a baseline');
  set.target.reps.max--;
  const weight = set.result!.measurement!;
  if ('value' in weight) weight.value = '105';
  expect(goal()?.title).toBe('Set a baseline');
});
it('adjusts the remaining reps from confirmed results without changing the prescription', async () => {
  const { current, evidence, goal } = await fixture();
  evidence.exposures.pop();
  const set = evidence.exposures[0].sets[0];
  set.result!.reps!.value = 9;
  expect(goal()?.reps).toEqual([10, 12]);
  const row = { targetId: current.initial.positions[0].targets[0].id, result: structuredClone(set.result) };
  current.results = [row] as ExecutionRead['results'];
  row.result!.reps!.value = 11;
  expect(goal()?.reps).toEqual([11, 11]);
  row.result!.reps!.value = 8;
  expect(goal()?.title).toBe('Stay in range');
});

it('breaks progression when a prescribed load or rest changed despite identical results', async () => {
  const { evidence, goal } = await fixture();
  const set = evidence.exposures[0].sets[0];
  set.target.measurement = { kind: 'externalLoad', value: '150', unit: 'lb', convention: 'barbellTotal', zeroMeaning: 'validZero' };
  expect(goal()?.title).toBe('Set a baseline');
  set.target.measurement = null;
  set.target.restSeconds = '300';
  expect(goal()?.title).toBe('Set a baseline');
});

it('requires two uninterrupted compatible exposures before carrying progression to a new block', async () => {
  const { evidence, goal } = await fixture(false, true);
  expect(evidence.previousProgram).toBe(true);
  expect(goal()?.increment).toBe('applied');
  evidence.exposures[1].sets[0].result!.rirSource = 'inherited';
  expect(goal()?.title).toBe('Set a baseline');
  evidence.exposures[1].sets[0].result!.rirSource = 'reported';
  evidence.exposures[1].sets[0].result!.measurement = { kind: 'bodyweight', convention: 'bodyweightOnly' };
  expect(goal()?.title).toBe('Set a baseline');
  evidence.deload = true;
  expect(goal()?.title).toBe('Deload');
  expect((await fixture(true, true)).goal()?.title).toBe('Set a baseline');
});
