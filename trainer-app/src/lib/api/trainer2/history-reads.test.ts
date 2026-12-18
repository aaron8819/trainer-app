// @vitest-environment node
import { randomUUID } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { afterEach, expect, it, vi } from 'vitest';
import { createHypertrophyPlan } from '../../engine/trainer2/plan-builder';
import { currentAssignment } from '../../engine/trainer2/exercise-swap';
import { ADD_SET_POLICY } from '../../trainer2-contracts/add-set';
import { SWAP_POLICY } from '../../trainer2-contracts/exercise-swap';
import { initialPrescription } from '../../trainer2-contracts/execution';
import { readExerciseHistory } from './exercise-history';
import { InvalidStartSnapshot, readHistoryExecutions } from './execution';
import { canonicalJson, integrityHash } from './integrity';

const principal = { accountId: 'synthetic', sessionId: 'session' };
afterEach(() => vi.unstubAllEnvs());

function fixture(count: number) {
  const { accountId } = principal;
  vi.stubEnv('TRAINER2_OWNER_USER_ID', accountId);
  const document = createHypertrophyPlan(randomUUID);
  const revision = { id: randomUUID(), planId: randomUUID(), document, contentHash: integrityHash(canonicalJson(document)) };
  const occurrence = document.occurrences[0];
  function workout(index: number) {
    const id = randomUUID();
    const startedAt = new Date(Date.UTC(2026, 10, 10 - index));
    const initial = initialPrescription.parse({
      schemaVersion: 1, kind: 'START', provenance: 'VERIFIED_START', policyVersion: 'trainer2-start-v1',
      executionId: id, accountId, planId: revision.planId, revisionId: revision.id, sourceContentHash: revision.contentHash,
      stage: document.stages[0], occurrence, progression: document.progression, startedAt: startedAt.toISOString(),
      instructions: { epoch: 0, revisionId: null, contentHash: 'b'.repeat(64),
        document: { version: 1, restrictions: [], exceptions: [] } },
      positions: occurrence.positions.map(p => ({ id: randomUUID(), sourcePositionId: p.id,
        targets: p.targets.map(t => ({ id: randomUUID(), sourceTargetId: t.id })) })),
    });
    const canonicalContent = canonicalJson(initial);
    const contentHash = integrityHash(canonicalContent);
    const row = { id, accountId, startedAt, initialPrescription: initial, canonicalContent, contentHash,
      planId: revision.planId, revisionId: revision.id, occurrenceId: occurrence.id, lifecycle: index ? 'Finished' : 'Open' };
    const finish = { executionId: id, actionId: randomUUID(), finishedAt: startedAt,
      expected: { contentHash, results: [] }, unknownTargetIds: [], planCompleted: false };
    const result = { executionId: id, targetId: initial.positions[0].targets[0].id, performedSetId: randomUUID(),
      actionId: randomUUID(), version: 2, reason: 'Correction', recordedAt: startedAt,
      result: { reps: { value: index + 5, basis: 'total' }, measurement: { kind: 'externalLoad', value: '100',
        unit: 'lb', convention: 'barbellTotal', zeroMeaning: 'validZero' }, rir: '2' } };
    return { row, finish, results: [result, { ...result, actionId: randomUUID(), version: 1, result: null }] };
  }
  const current = workout(0);
  const candidates = Array.from({ length: count }, (_, i) => workout(i + 1));
  const page = candidates.slice(0, 5).reverse();
  const ids = candidates.slice(0, 5).map(c => c.row.id);
  const db = {
    trainer2Owner: { findMany: vi.fn().mockResolvedValue([{ id: 1, accountId, sessionEpoch: 1 }]) },
    trainer2DeviceSession: { findUnique: vi.fn().mockResolvedValue({ ownerId: 1, epoch: 1,
      expiresAt: new Date('2100-01-01'), absoluteExpiresAt: new Date('2100-01-01') }) },
    trainer2Execution: { findFirst: vi.fn().mockResolvedValue(current.row),
      findMany: vi.fn().mockResolvedValue(page.map(c => c.row)) },
    trainer2SetResultRevision: { findMany: vi.fn().mockImplementation(({ where }) =>
      typeof where.executionId === 'string' ? [] : page.flatMap(c => c.results)) },
    $queryRaw: vi.fn().mockResolvedValue([]),
    trainer2SetSkip: { findMany: vi.fn().mockResolvedValue([]) },
    trainer2ExerciseAddition: { findMany: vi.fn().mockResolvedValue([]) },
    trainer2SetAddition: { findMany: vi.fn().mockResolvedValue([]) },
    trainer2ExerciseSwap: { findMany: vi.fn().mockResolvedValue([]) },
    trainer2ExecutionFinish: { findUnique: vi.fn().mockResolvedValue(null),
      findMany: vi.fn().mockImplementation(({ take }) => (take ? candidates : page).map(c => c.finish)) },
    trainer2ExecutionDiscard: { findUnique: vi.fn().mockResolvedValue(null), findMany: vi.fn().mockResolvedValue([]) },
    trainer2PlanRevision: { findMany: vi.fn().mockResolvedValue([revision]) },
  };
  const tx = db as unknown as Prisma.TransactionClient;
  const read = () => readExerciseHistory(tx, principal, current.row.id, current.row.initialPrescription.positions[0].id, undefined, 'assigned');
  return { db, tx, read, ids, candidates };
}

it.each([1, 6])('reads one scoped batch for %i candidates and restores page order', async count => {
  const { db, read, ids } = fixture(count);
  const page = await read();
  expect(page?.sessions.map(s => s.executionId)).toEqual(ids);
  expect(page?.sessions.map(s => s.sets[0].result.reps?.value)).toEqual(ids.map((_, i) => i + 6));
  expect(page?.sessions.every(s => s.deload === false)).toBe(true);
  expect(page?.nextCursor).toBe(count === 6 ? ids[4] : null);
  const accountId = principal.accountId;
  expect(db.trainer2Execution.findMany).toHaveBeenCalledExactlyOnceWith({ where: { accountId, id: { in: ids } } });
  const scoped = expect.objectContaining({ where: { accountId, executionId: { in: ids } } });
  for (const table of [db.trainer2SetSkip, db.trainer2ExerciseAddition, db.trainer2SetAddition,
    db.trainer2ExerciseSwap, db.trainer2ExecutionDiscard]) {
    expect(table.findMany).toHaveBeenCalledExactlyOnceWith(scoped);
  }
  expect(db.trainer2SetResultRevision.findMany).toHaveBeenCalledTimes(2);
  expect(db.trainer2SetResultRevision.findMany).toHaveBeenLastCalledWith(scoped);
  expect(db.trainer2ExecutionFinish.findMany).toHaveBeenCalledTimes(2);
  expect(db.trainer2ExecutionFinish.findMany).toHaveBeenLastCalledWith(scoped);
  expect(db.trainer2PlanRevision.findMany).toHaveBeenCalledOnce();
  expect(db.trainer2Execution.findFirst).toHaveBeenCalledOnce();
  expect(db.trainer2ExecutionFinish.findUnique).toHaveBeenCalledOnce();
  expect(db.trainer2ExecutionDiscard.findUnique).toHaveBeenCalledOnce();
  expect(db.$queryRaw).toHaveBeenCalledTimes(4);
  expect(db.trainer2Owner.findMany).toHaveBeenCalledTimes(2);
  expect(db.trainer2DeviceSession.findUnique).toHaveBeenCalledTimes(2);
});

it('keeps added sets, skips and latest corrections attached to their own execution', async () => {
  const { db, read, candidates, ids } = fixture(2);
  const [first, second] = candidates;
  const { initialPrescription: start, startedAt, contentHash } = first.row;
  const positionId = start.positions[0].id;
  const { exercise, targets } = start.occurrence.positions[0];
  const extra = { ...targets[0], id: randomUUID(), classification: 'working', required: true };
  const content = { policyVersion: ADD_SET_POLICY, positionId, ordinal: 1, target: extra, exercise,
    assignment: currentAssignment({ contentHash }, positionId) };
  db.trainer2SetAddition.findMany.mockResolvedValue([{ executionId: ids[0], actionId: randomUUID(),
    contentHash: integrityHash(canonicalJson(content)), content, recordedAt: startedAt }]);
  db.trainer2SetSkip.findMany.mockResolvedValue([{ executionId: ids[0], actionId: randomUUID(),
    targetId: start.positions[0].targets[1].id, skippedAt: startedAt }]);
  const extraResult = { ...first.results[0], targetId: extra.id, performedSetId: randomUUID(), actionId: randomUUID() };
  const cleared = { ...second.results[0], version: 3, result: null, actionId: randomUUID() };
  db.trainer2SetResultRevision.findMany.mockResolvedValueOnce([]).mockResolvedValueOnce([
    cleared, ...second.results, extraResult, ...first.results,
  ]);
  const page = await read();
  expect(page?.sessions.map(s => s.executionId)).toEqual([ids[0]]);
  expect(page?.sessions[0].sets.map(s => s.number)).toEqual([1, targets.length + 1]);
});

it('stops at an ambiguous swapped exercise before an invalid older snapshot', async () => {
  const { db, read, candidates } = fixture(6);
  const { id, initialPrescription: start, startedAt } = candidates[0].row;
  const positionId = start.positions[1].id;
  const { exercise, targets } = start.occurrence.positions[0];
  const content = { policyVersion: SWAP_POLICY, positionId, restoreOriginal: false, exercise, targets };
  db.trainer2ExerciseSwap.findMany.mockResolvedValue([{ executionId: id, positionId, version: 1,
    actionId: randomUUID(), previousActionId: null, instructionEpoch: 0, contentHash: integrityHash(canonicalJson(content)),
    content, recordedAt: startedAt }]);
  candidates[1].row.contentHash = 'invalid';
  expect(await read()).toMatchObject({ limited: true, nextCursor: null, sessions: [] });
  expect(db.trainer2PlanRevision.findMany).not.toHaveBeenCalled();
});

it('rejects inconsistent finish records', async () => {
  const { db, read, candidates } = fixture(1);
  db.trainer2ExecutionFinish.findMany.mockResolvedValueOnce([candidates[0].finish]).mockResolvedValueOnce([]);
  await expect(read()).rejects.toThrow(InvalidStartSnapshot);
});

it('validates snapshots only as the consumer reaches them', async () => {
  const { tx, ids, candidates } = fixture(2);
  candidates[1].row.contentHash = 'invalid';
  const page = readHistoryExecutions(tx, principal, ids);
  expect((await page.next()).value).toMatchObject({ executionId: ids[0] });
  await expect(page.next()).rejects.toThrow(InvalidStartSnapshot);
});

it('rejects unauthorized or oversized batches before reading execution data', async () => {
  const { tx, db, ids } = fixture(5);
  await expect(readHistoryExecutions(tx, principal, [...ids, randomUUID()]).next()).rejects.toThrow(RangeError);
  db.trainer2DeviceSession.findUnique.mockResolvedValue(null);
  await expect(readHistoryExecutions(tx, principal, ids).next()).rejects.toThrow('UNAUTHORIZED');
  expect(db.trainer2Execution.findMany).not.toHaveBeenCalled();
});
