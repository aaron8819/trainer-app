import { readFileSync } from 'node:fs';
import { authWebPlatformEnvironment } from './auth-web-environment';
import { chromium } from '@playwright/test';
import { resolve } from 'node:path';
import { readTrainingEvidence } from '../../src/lib/api/trainer2/training-evidence';
import { trainingExport } from '../../src/lib/api/trainer2/training-export';
import { fixtureHistorySets } from '../../src/lib/operations/trainer2-fixture';
import { saveSetResult } from '../../src/lib/api/trainer2/set-results';
import { previewExerciseSwap, swapExercise } from '../../src/lib/api/trainer2/exercise-swap';
import { catalog, catalogExercise } from '../../src/lib/engine/trainer2/catalog';
import { canonicalJson, integrityHash } from '../../src/lib/api/trainer2/integrity';
import { importProgram } from '../../src/lib/engine/trainer2/program-exchange';
import { createDraft, readDraft } from '../../src/lib/api/trainer2/planning';
import { activatePlan } from '../../src/lib/api/trainer2/activation';
import { amendPendingExercise, previewPendingExerciseAmendment } from '../../src/lib/api/trainer2/plan-exercise-amendment';
import { concludePlan } from '../../src/lib/api/trainer2/conclude-plan';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { expect as baseExpect } from '@playwright/test';
import { runHomeProgramFixture } from './home-program-fixture';
import { readExecution, readNextWorkout, startOccurrence } from '../../src/lib/api/trainer2/execution';
import { advanceWeek } from '../../src/lib/api/trainer2/advance-week';
import { finishExecution } from '../../src/lib/api/trainer2/workout-finish';
import { readExecutionWithPrevious } from '../../src/lib/api/trainer2/previous-performance';
import { reviewedResults } from '../../src/lib/trainer2-contracts/workout-finish';
import { acceptedFixtureResult as accepted } from '../../src/lib/operations/trainer2-fixture';

const expect = baseExpect.configure({ timeout: 60000 });
type Fixture = Parameters<NonNullable<Parameters<typeof runHomeProgramFixture>[2]>>[0];

type DatabaseJourney = Parameters<NonNullable<Parameters<typeof runHomeProgramFixture>[6]>>[0];
async function measure({ reader, principal, queryCount, pass }: DatabaseJourney, id: string, prior: number) {
  for (const read of [readExecutionWithPrevious, readExecution]) {
    const times: number[] = [];
    let queries = 0;
    for (let i = 0; i < 3; i++) {
      const start = performance.now(), before = queryCount();
      const row = await reader.$transaction(async tx => {
        await tx.$executeRaw`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY`;
        return read(tx, principal, id);
      }, { timeout: 15000 });
      assert.equal(row?.executionId, id);
      queries = queryCount() - before;
      times.push(Math.round(performance.now() - start));
    }
    if (read === readExecution) assert.equal(queries, 12);
    pass(JSON.stringify({ prior, read: read.name, queries, medianMs: times.sort((a,b) => a-b)[1] }));
  }
}

async function verifyExport(reader: DatabaseJourney['reader'], accountId: string, data: Awaited<ReturnType<typeof trainingExport>>) {
  const where = { accountId };
  const counts = {
    plans: await reader.trainer2Plan.count({ where }),
    revisions: await reader.trainer2PlanRevision.count({ where }),
    instructions: await reader.trainer2InstructionRevision.count({ where }),
    decisions: await reader.trainer2PlanDecision.count({ where }),
    amendments: await reader.trainer2PlanExerciseAmendment.count({ where }),
    advances: await reader.trainer2WeekAdvance.count({ where }),
    skippedWorkouts: await reader.trainer2OccurrenceSkip.count({ where }),
    executions: await reader.trainer2Execution.count({ where }),
    swaps: await reader.trainer2ExerciseSwap.count({ where }),
    addedExercises: await reader.trainer2ExerciseAddition.count({ where }),
    addedSets: await reader.trainer2SetAddition.count({ where }),
    skippedSets: await reader.trainer2SetSkip.count({ where }),
    results: await reader.trainer2SetResultRevision.count({ where }),
    finishes: await reader.trainer2ExecutionFinish.count({ where }),
    discards: await reader.trainer2ExecutionDiscard.count({ where }),
  };
  assert.deepEqual(data.counts, counts);
  for (const [key, count] of Object.entries(counts)) {
    assert.equal(data.records[key].length, count);
    assert.ok(data.records[key].every((row: { accountId: string }) => row.accountId === accountId));
  }
  assert.equal(data.recordsSha256, integrityHash(canonicalJson(data.records)));
  assert.doesNotMatch(JSON.stringify(data), /passcodeVerifier|tokenHash|submittedEnvelope/);
  if (process.argv.includes('--qualify')) {
    const { instructions, skippedWorkouts, executions, discards, addedExercises, results, revisions, amendments } = data.records;
    assert.equal(instructions[0].document.restrictions[0].instruction, 'Synthetic exclusion');
    const discarded = executions.find((e: { id: string }) => e.id === discards[0].executionId);
    assert.equal(discarded.lifecycle, 'Discarded');
    assert.equal(discarded.occurrenceId, skippedWorkouts[0].occurrenceId);
    assert.equal(discarded.revisionId, skippedWorkouts[0].revisionId);
    assert.equal(addedExercises[0].content.position.exercise.catalogId, 't2:barbell-bench-press');
    assert.equal(addedExercises[0].content.position.targets[0].reps.min, 7);
    assert.ok(results.some((r: { executionId: string }) => r.executionId === addedExercises[0].executionId));
    assert.ok(new Set(executions.map((e: { planId: string }) => e.planId)).size >= 2);
    for (const e of executions) {
      const revision = revisions.find((r: { id: string }) => r.id === e.revisionId);
      assert.equal(revision.planId, e.planId);
      assert.equal(revision.contentHash, e.initialPrescription.sourceContentHash);
      assert.equal(integrityHash(canonicalJson(e.initialPrescription)), e.contentHash);
    }
    for (const edit of amendments) assert.equal(integrityHash(canonicalJson(edit.content)), edit.contentHash);
    assert.ok(data.records.results.some((r: { version: number }) => r.version > 1));
    assert.deepEqual(data.records.swaps, JSON.parse(JSON.stringify(await reader.trainer2ExerciseSwap.findMany({ where }))));
  }
  assert.deepEqual(data.records.results, JSON.parse(JSON.stringify(await reader.trainer2SetResultRevision.findMany({
    where, orderBy: [{ performedSetId: 'asc' }, { version: 'asc' }],
  }))));
}

async function history(fixture: Fixture | DatabaseJourney) {
  const originalResults = (await readExecution(fixture.reader, fixture.principal, fixture.executionId))!.results;
  const { db, reader, principal, accountId, planId, executionId } = fixture;
  const envelope = () => ({ schemaVersion: 1, actionId: randomUUID(), deviceId: randomUUID(),
    originatingAccountId: accountId, ownershipEpoch: 0, dependsOn: [] });
  const finish = async (id: string) => accepted(await finishExecution(db, principal, {
    ...envelope(), commandType: 'FinishExecution', target: { executionId: id },
    expected: reviewedResults((await readExecution(reader, principal, id))!), intent: { acknowledgeUnrecorded: true },
  }));
  const conclude = (next: Awaited<ReturnType<typeof readNextWorkout>>) => ({
    ...envelope(), commandType: 'ConcludePlan', target: { planId }, intent: {},
    expected: { planRevisionId: next.revisionId, acceptedSequence: next.acceptedSequence },
  });
  const original = conclude(await readNextWorkout(reader, principal, planId));
  const blocked = await concludePlan(db, principal, original);
  assert.ok(blocked.outcome.status === 'Conflict' && blocked.outcome.code === 'OPEN_EXECUTION_CONFLICT');
  await finish(executionId);
  const stale = await concludePlan(db, principal, { ...original, actionId: randomUUID() });
  assert.ok(stale.outcome.status === 'Conflict' && stale.outcome.code === 'STALE_PLAN_BINDING');
  fixture.pass('Open workout and stale program confirmation blocked');
  for (let count = 3; count <= 19;) {
    const next = await readNextWorkout(reader, principal, planId);
    if (next.week.ready) {
      accepted(await advanceWeek(db, principal, { ...envelope(), commandType: 'AdvanceWeek', target: { planId },
        expected: { planRevisionId: next.revisionId, acceptedSequence: next.acceptedSequence,
          weekIndex: next.week.index, firstOccurrenceId: next.week.firstOccurrenceId }, intent: {} }));
      continue;
    }
    if (count === 3 && !next.amendment) {
      const occurrence = next.occurrence!;
      const intent = { positions: [{ occurrenceId: occurrence.id, positionId: occurrence.positions[0].id }], min: 9, max: 11, restSeconds: 135 };
      const { expected } = await previewPendingExerciseAmendment(reader, principal, { planId, intent });
      const change = { ...envelope(), commandType: 'AmendPendingExercise', target: { planId }, intent, expected };
      assert.equal(accepted(await amendPendingExercise(db, principal, change)).version, 1);
      const retry = await amendPendingExercise(db, principal, { ...change, actionId: randomUUID() });
      assert.ok(retry.outcome.status === 'Conflict' && retry.outcome.code === 'STALE_AMENDMENT');
      continue;
    }
    const start = accepted(await startOccurrence(db, principal, { ...envelope(), commandType: 'StartOccurrence',
      target: { planId, occurrenceId: next.eligibleOccurrenceIds[0] },
      expected: { planRevisionId: next.revisionId, instructionEpoch: next.instructionEpoch, amendmentVersion: next.amendment?.version ?? 0 }, intent: {} }));
    if (count === 3) {
      const snapshot = (await readExecution(reader, principal, start.executionId))!.initial;
      const p = snapshot.occurrence.positions[0];
      const target = p.targets.find(t => t.classification === 'working')!;
      assert.equal(target.reps.min, 9);
      assert.equal(target.restSeconds, '135');
      await assert.rejects(previewPendingExerciseAmendment(reader, principal, { planId, intent: {
        positions: [{ occurrenceId: snapshot.occurrence.id, positionId: p.id }], min: 6, max: 8, restSeconds: 90,
      } }), /POSITION_NOT_PENDING/);
      fixture.pass('Amendment applied at START, stale version and started workout blocked');
    }
    if ([4, 12, 19].includes(count)) await measure(fixture, start.executionId, count);
    if (process.argv.includes('--qualify')) {
      const { initial } = (await readExecution(reader, principal, start.executionId))!;
      for (const [index, p] of initial.occurrence.positions.entries()) {
        if (p.exercise.kind !== 'catalogSnapshot' || p.exercise.loadKind !== 'externalLoad') continue;
        const { result, targets } = fixtureHistorySets(initial, index);
        for (const target of targets) {
          const intent = { result: { ...result, rirSource: 'reported' } };
          accepted(await saveSetResult(db, principal, { ...envelope(), commandType: 'RecordSetResult', target, intent, expected: { resultVersion: 0 } }));
        }
      }
    }
    await finish(start.executionId);
    count++;
  }
  const command = conclude(await readNextWorkout(reader, principal, planId));
  assert.equal(accepted(await concludePlan(db, principal, command)).lifecycle, 'ConcludedEarly');
  assert.equal((await concludePlan(db, principal, command)).replayed, true);
  assert.deepEqual((await readExecution(reader, principal, executionId))?.results, originalResults);
  fixture.pass('Early conclusion replayed once and retained logged sets');
  if ('page' in fixture) {
    await fixture.page.goto(fixture.base + '/trainer2?view=program');
    await expect(fixture.page.getByText(/Ended early/).first()).toBeVisible();
    await fixture.page.getByText(process.argv.includes('--qualify') ? /Saved workouts \(19\)/ : /Saved workouts \(20\)/).click();
    await expect(fixture.page.locator('a[href="/trainer2/dev/executions/' + executionId + '"]')).toBeVisible();
    await fixture.page.getByText('Review training with ChatGPT or Codex').click();
    await fixture.page.getByLabel('Training review scope').selectOption({ index: 2 });
    await fixture.page.getByRole('button', { name: 'Prepare finished workouts' }).click();
    await expect(fixture.page.getByRole('button', { name: 'Copy training review request' })).toBeVisible();
    fixture.pass('Previous program exposed nineteen finished workouts and a skip and prepared a verified weekly review');
  }

  const replacement = randomUUID();
  const intent = importProgram(JSON.stringify({
    context: 'fixture', version: 1, name: 'Next synthetic block',
    workouts: ['incline-dumbbell-bench-press', 'barbell-back-squat', 'bodyweight-45-degree-back-extension', 'leg-press'].map((id, i) => ({
      name: 'Session ' + (i + 1),
      exercises: [{ catalogId: 't2:' + id, role: 'Main lift', sets: 3, min: 8, max: 12, restSeconds: 120 }],
    })),
  }), 'fixture');
  accepted(await createDraft(db, principal, { ...envelope(), commandType: 'CreateDraft', target: { planId: replacement }, expected: {}, intent }));
  const draft = (await readDraft(reader, principal, replacement))!;
  assert.equal(draft.state.lifecycle, 'Draft');
  accepted(await activatePlan(db, principal, { ...envelope(), commandType: 'ActivatePlan', target: { planId: replacement },
    expected: { planRevisionId: draft.revisionId }, intent: { reviewed: draft.activation } }));
  const next = await readNextWorkout(reader, principal, replacement);
  const started = accepted(await startOccurrence(db, principal, { ...envelope(), commandType: 'StartOccurrence',
    target: { planId: replacement, occurrenceId: next.eligibleOccurrenceIds[0] },
    expected: { planRevisionId: next.revisionId, instructionEpoch: next.instructionEpoch }, intent: {} }));
  const read = await reader.$transaction(tx => readExecutionWithPrevious(tx, principal, started.executionId));
  assert.ok(read?.firstSetLoads?.length);
  const source = await readExecution(reader, principal, read.firstSetLoads[0].executionId);
  assert.equal(source?.initial.planId, planId);
  if (process.argv.includes('--qualify')) {
    const schedule = (await readTrainingEvidence(reader, principal, { planId })).programs[0].schedule;
    assert.equal(schedule.find(day => day.executionId === source!.executionId)?.deload, false);
    assert.equal(schedule.find(day => day.executionId === read.previous?.[0].executionId)?.deload, true);
    fixture.pass('Last deload stayed visible while prefill used the earlier compatible working load');
  }
  if (process.argv.includes('--qualify')) {
    const target = { executionId: started.executionId, positionId: read.initial.positions[0].id };
    const intent = { restoreOriginal: false, catalogId: 't2:barbell-bench-press' };
    const { contentHash, assignment, instructionEpoch, effectiveHash } = await previewExerciseSwap(reader, principal, { ...target, intent });
    const swap = () => swapExercise(db, principal, { ...envelope(), commandType: 'SwapExercise', target, intent,
      expected: { contentHash, assignment, instructionEpoch, effectiveHash } });
    const races = await Promise.all([swap(), swap()]);
    assert.equal(races.filter(r => r.outcome.status === 'Accepted').length, 1);
    assert.equal((await readExecution(reader, principal, started.executionId))!.swaps?.length, 1);
    fixture.pass('Concurrent swaps accepted exactly one assignment');
  }
  await finish(started.executionId);
  if (process.argv.includes('--qualify')) {
    const pending = await readNextWorkout(reader, principal, replacement);
    const day = pending.effectiveOccurrences![2];
    const positions = [{ occurrenceId: day.id, positionId: day.positions[0].id }];
    const prescribe = { positions, min: 10, max: 14, restSeconds: 155 };
    const substitute = { positions, catalogId: 't2:45-degree-back-extension' };
    for (const change of [prescribe, substitute, { ...prescribe, min: 11 },
      { positions, series: { sets: null, exercise: day.positions[0].exercise } }, substitute]) {
      const request = { planId: replacement, intent: change };
      const preview = await previewPendingExerciseAmendment(reader, principal, request);
      accepted(await amendPendingExercise(db, principal, { ...envelope(), commandType: 'AmendPendingExercise',
        target: { planId: replacement }, intent: change, expected: preview.expected }));
      const actual = (await readNextWorkout(reader, principal, replacement)).effectiveOccurrences![2].positions[0];
      assert.deepEqual(actual.targets, preview.content.replacements[0].targets);
      assert.deepEqual(actual.exercise, preview.content.replacements[0].exercise);
      assert.equal(actual.targets[0].restSeconds, '155');
    }
    fixture.pass('Successive substitutions and prescription changes composed in both orders');
    const days = pending.effectiveOccurrences!.filter(o => o.workoutKey === pending.occurrence!.workoutKey);
    const original = days[0].positions[0].exercise;
    assert.ok(original.kind === 'catalogSnapshot');
    const alternative = catalog.find(e => e.id !== original.catalogId && e.purpose === original.purpose && e.repBasis === original.repBasis)!;
    const intent = { positions: days.map(o => ({ occurrenceId: o.id, positionId: o.positions[0].id })),
      series: { sets: 4, exercise: catalogExercise(alternative) } };
    const { expected, content } = await previewPendingExerciseAmendment(reader, principal, { planId: replacement, intent });
    assert.deepEqual(content.replacements.map(p => p.targets.length), [4,4,4,4,2]);
    accepted(await amendPendingExercise(db, principal, { ...envelope(), commandType: 'AmendPendingExercise',
      target: { planId: replacement }, intent, expected }));
    const after = await readNextWorkout(reader, principal, replacement);
    assert.deepEqual(after.occurrence!.positions[0].targets, content.replacements[0].targets);
    const update = { ...intent, series: { sets: 3, exercise: null } };
    const preview = await previewPendingExerciseAmendment(reader, principal, { planId: replacement, intent: update });
    const start = () => startOccurrence(db, principal, { ...envelope(), commandType: 'StartOccurrence',
      target: { planId: replacement, occurrenceId: days[0].id }, expected: { planRevisionId: after.revisionId,
        instructionEpoch: after.instructionEpoch, amendmentVersion: after.amendment!.version }, intent: {} });
    const [editing, starting] = await Promise.all([
      amendPendingExercise(db, principal, { ...envelope(), commandType: 'AmendPendingExercise', target: { planId: replacement }, intent: update, expected: preview.expected }),
      start(),
    ]);
    assert.equal([editing, starting].filter(r => r.outcome.status === 'Accepted').length, 1);
    if (starting.outcome.status === 'Accepted') {
      assert.deepEqual((await readExecution(reader, principal, starting.outcome.result.executionId))!.initial.occurrence.positions[0].targets, content.replacements[0].targets);
      await finish(starting.outcome.result.executionId);
    }
    fixture.pass('Five remaining exercise and set-count changes preserved deload and serialized against START');
  }
  if (process.argv.includes('--qualify')) {
    const latest = await readTrainingEvidence(reader, principal, 'latest');
    assert.equal(latest.rows.length, 20);
    assert.ok(latest.programs.some(p => p.schedule.some(o => o.status === 'Skipped')));
    assert.ok(latest.programs.some(p => p.schedule.some(o => o.deload)));
    assert.ok(latest.programs.some(p => p.amendments.length >= 6));
    assert.ok(latest.programs.every(p => p.schedule.length === 20));
    assert.equal(latest.instructionEpoch, 1);
    fixture.pass('Batched training evidence matched both program schedules, deloads, amendments and exclusions');
  }
  fixture.pass('Imported draft activated separately and reused compatible load evidence from previous program');

  if (!('page' in fixture)) {
    const data = await trainingExport(reader, principal);
    await verifyExport(reader, accountId, data);
    fixture.pass('Portable export matched all ' + data.counts.results + ' dense result revisions and swap history');
    return;
  }
  const page = fixture.page;
  await page.goto(fixture.base + '/trainer2/dev/drafts?planId=' + replacement + '&view=program');
  await page.getByText('End program early', { exact: true }).click();
  await page.getByRole('button', { name: 'End this program' }).click();
  await page.getByRole('button', { name: 'Confirm end program' }).click();
  await expect(page.getByText(/Ended early/)).toHaveCount(2);
  assert.equal((await readDraft(reader, principal, replacement))?.state.lifecycle, 'ConcludedEarly');
  assert.deepEqual((await readExecution(reader, principal, executionId))?.results, originalResults);
  fixture.pass('Browser ended replacement with pending workouts and preserved prior history');
}

async function run(fixture: Fixture) {
  const { page, base, accountId, executionId, reader, principal, pass } = fixture;
  const url = base + '/trainer2/dev/executions/' + executionId;
  const get = async () => (await readExecution(reader, principal, executionId))!;
  const [a,b,c] = (await get()).initial.positions;
  const jump = page.getByLabel('Jump to exercise');
  const reps = (n: number) => page.getByLabel('Set ' + n + ' Actual reps', { exact: true });
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const timerKey = 'trainer2-rest:' + accountId + ':' + executionId;
  const deadline = () => page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? 'null')?.deadline, timerKey);
  await page.setViewportSize({ width: 390, height: 844 });
  page.on('pageerror', error => console.error('Synthetic page error', error.message));
  await page.goto(url, { timeout: 240000 });
  // Cold Next development compilation can outlast the interaction budget.
  await expect(jump).toHaveValue(a.id, { timeout: 240000 });
  await button('Rest timer').click();
  await button('1:30').click();
  await reps(1).fill('7');
  await button('Do later').click();
  await expect(jump).toHaveValue(b.id);
  await reps(1).fill('9');
  await page.reload();
  await expect(jump).toHaveValue(b.id);
  await expect(reps(1)).toHaveValue('9');
  assert.equal(await jump.locator('option').last().getAttribute('value'), a.id);
  await expect(button('Rest timer')).toContainText('1:30');
  await button('Rest timer').click();
  await button('Workout default').click();
  pass('Deferred order, active position and draft survived reload at 390px');
  const key = 'trainer2-result:' + accountId + ':' + executionId + ':' + b.targets[0].id;
  for (const fault of ['assignment', 'corrupt', 'other account'] as const) {
    const state = await page.context().storageState();
    const draft = state.origins.flatMap(o => o.localStorage).find(row => row.name === key)!;
    if (fault === 'assignment') {
      const value = JSON.parse(draft.value);
      value.assignment = { ...value.assignment, positionId: b.id, version: 1, actionId: randomUUID(), contentHash: '1'.repeat(64) };
      draft.value = JSON.stringify(value);
    } else if (fault === 'corrupt') draft.value = '{';
    else draft.name = draft.name.replace(accountId, randomUUID());
    const context = await page.context().browser()!.newContext({ storageState: state, viewport: { width: 390, height: 844 } });
    try {
      const tab = await context.newPage();
      await tab.goto(url, { timeout: 120000 });
      await expect(tab.getByLabel('Jump to exercise')).toHaveValue(b.id);
      if (fault === 'assignment') await expect(tab.getByRole('button', { name: 'Review latest result' })).toBeVisible();
      else if (fault === 'corrupt') {
        await expect(tab.getByText(/retained result request could not be read/).first()).toBeVisible();
        tab.once('dialog', dialog => void dialog.accept());
        await tab.getByRole('button', { name: 'Discard device copy' }).click();
        await expect(tab.getByLabel('Set 1 Actual reps', { exact: true })).toBeEnabled();
        assert.equal(await tab.evaluate(k => localStorage.getItem(k), key), null);
      }
      else await expect(tab.getByLabel('Set 1 Actual reps', { exact: true })).not.toHaveValue('9');
      assert.equal((await get()).results.length, 0);
      pass('Isolated retained draft fault without writing a result: ' + fault);
    } finally { await context.close(); }
  }
  if (process.argv.includes('--restart')) {
    const profile = resolve(fixture.artifact, 'restart-profile');
    const launch = () => chromium.launchPersistentContext(profile, { env: authWebPlatformEnvironment(process.env), headless: true, viewport: { width: 390, height: 844 } });
    const cookies = await page.context().cookies();
    const first = await launch();
    try {
      await first.addCookies(cookies);
      const tab = await first.newPage();
      await tab.goto(url, { timeout: 120000 });
      await tab.getByLabel('Set 1 Actual reps', { exact: true }).fill('11');
      await expect.poll(() => tab.evaluate(k => localStorage.getItem(k), 'trainer2-result:' + accountId + ':' + executionId + ':' + a.targets[0].id)).toContain('11');
    } finally { await first.close(); }
    const second = await launch();
    try {
      await second.addCookies(cookies);
      const tab = await second.newPage();
      await tab.goto(url, { timeout: 120000 });
      await expect(tab.getByLabel('Set 1 Actual reps', { exact: true })).toHaveValue('11');
      pass('Persistent Chromium process closed and relaunched with the draft intact');
    } finally { await second.close(); }
  }
  const sibling = await page.context().newPage();
  try {
    await sibling.goto(url, { timeout: 120000 });
    const field = sibling.getByLabel('Set 1 Actual reps', { exact: true });
    await expect(sibling.getByText(/Waiting for workout access/)).toBeVisible();
    await expect(field).toHaveCount(0);
    await reps(1).fill('12');
    await page.goto('about:blank');
    await expect(field).toHaveValue('12');
    await field.fill('9');
    await page.goto(url, { timeout: 120000 });
    await expect(page.getByText(/Waiting for workout access/)).toBeVisible();
    pass('Overlapping tabs transferred ownership and retained current input');
  } finally { await sibling.close(); }
  await expect(reps(1)).toHaveValue('9');
  await button('+ Add set').click();
  await button('Add set').click();
  await expect.poll(async () => (await get()).additions?.length).toBe(1);
  await expect(reps(1)).toHaveValue('9');
  await expect(jump).toHaveValue(b.id);
  pass('Adding a set preserved selection and input');
  const path = '**/api/trainer2/executions/results';
  const posts: string[] = [];
  await page.route(path, async route => {
    posts.push(route.request().postData()!);
    const response = await route.fetch();
    assert.equal(response.status(), 200);
    await new Promise(resolve => setTimeout(resolve, 8000));
    await route.fulfill({ status: 200, json: { lost: true } });
  }, { times: 1 });
  await button('Log set').click();
  const original = await deadline();
  assert.ok(original);
  await expect(button('Retry save')).toBeVisible();
  assert.equal((await get()).results.length, 1);
  const restored = await page.context().browser()!.newContext({
    storageState: await page.context().storageState(), viewport: { width: 390, height: 844 },
  });
  try {
    const tab = await restored.newPage();
    await tab.goto(url, { timeout: 120000 });
    await expect(tab.getByRole('button', { name: 'Retry save', exact: true })).toBeVisible();
    await expect(tab.getByLabel('Jump to exercise')).toHaveValue(b.id);
    assert.equal(await tab.evaluate(key => JSON.parse(localStorage.getItem(key)!).deadline, timerKey), original);
    pass('Fresh browser context recovered the pending action and rest without session storage');
  } finally { await restored.close(); }
  await page.reload();
  await expect(button('Retry save')).toBeVisible();
  await page.route(path, async route => {
    posts.push(route.request().postData()!);
    await route.continue();
  }, { times: 1 });
  const readback = page.waitForResponse(r => r.url().endsWith('/'+executionId+'?view=results'));
  await button('Retry save').click();
  assert.equal((await readback).status(), 200);
  await expect(reps(2)).toBeVisible();
  await expect(jump).toHaveValue(b.id);
  assert.equal(posts[0], posts[1]);
  assert.equal((await get()).results.length, 1);
  assert.equal(await deadline(), original);
  pass('Eight-second lost reply and exact retry retained one result, original deadline and B set 2');
  await reps(2).fill('8');
  await page.route(path, route => route.fulfill({ status: 401, json: {} }), { times: 1 });
  await button('Log set').click();
  await expect(page.getByText(/Sign in to the same account/)).toBeVisible();
  await expect(reps(2)).toHaveValue('8');
  await page.route(path, async route => {
    const response = await route.fetch();
    await jump.selectOption(c.id);
    await route.fulfill({ response });
  }, { times: 1 });
  await button('Retry save').click();
  await expect.poll(async () => (await get()).results.length).toBe(2);
  await expect(jump).toHaveValue(c.id);
  await expect(page.getByText('Saving…').first()).toHaveCount(0);
  await expect(jump).toHaveValue(c.id);
  await button('Skip set').click();
  await expect.poll(async () => (await get()).skips?.length).toBe(1);
  await expect(reps(2)).toBeVisible();
  await expect(jump).toHaveValue(c.id);
  pass('Skip advanced within the manually selected exercise');
  await jump.selectOption(a.id);
  await expect(reps(1)).toHaveValue('7');
  pass('Expired login retained input and late acknowledgement respected manual selection');
  await page.evaluate(() => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith('trainer2-result:')) throw new Error('Full');
      set.call(this, key, value);
    };
  });
  await reps(1).fill('6');
  await expect(page.getByText(/Browser storage is unavailable/).first()).toBeVisible();
  await page.reload();
  await expect(reps(1)).toHaveValue('7');
  pass('Storage failure warned and preserved the last durable draft');
  await page.route(path, async route => {
    const other = await route.fetch({ postData: { ...route.request().postDataJSON(), actionId: randomUUID() } });
    assert.equal(other.status(), 200);
    await route.continue();
  }, { times: 1 });
  await button('Log set').click();
  await expect(button('Review latest result')).toBeVisible();
  await page.reload();
  await expect(button('Review latest result')).toBeVisible();
  assert.equal((await get()).results.length, 3);
  pass('Competing save required explicit review after reload');
  await measure(fixture, executionId, 2);
  await history(fixture);
  const address = base + '/api/trainer2/export';
  const anonymous = await fetch(address);
  assert.ok([401, 403].includes(anonymous.status));
  const headers = await page.evaluate(async url => {
    const response = await fetch(url);
    return { status: response.status, cache: response.headers.get('cache-control') };
  }, address);
  assert.equal(headers.status, 200);
  assert.match(headers.cache ?? '', /no-store/);
  await page.getByText('Export training data', { exact: true }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: /Download training JSON/ }).click();
  const file = await download;
  assert.equal(file.suggestedFilename(), 'trainer2-training-v1.json');
  const downloaded = resolve(fixture.artifact, 'synthetic-export.json');
  await file.saveAs(downloaded);
  const data = JSON.parse(readFileSync(downloaded, 'utf8'));
  assert.equal(data.version, 1);
  await verifyExport(reader, accountId, data);
  pass('Private versioned export verified against all result revisions and original measurement values');
}

process.env.NEXT_PUBLIC_TRAINER_STUDIO = '1';
process.env.NEXT_PUBLIC_TRAINER_PILOT_LOGGER = '1';
process.env.NEXT_PUBLIC_TRAINER_V6 = '1';
runHomeProgramFixture(false, false, run, false, undefined, process.argv.includes('--qualify'), process.argv.includes('--database') ? history : undefined).catch(error => { console.error(error); process.exitCode = 1; });
