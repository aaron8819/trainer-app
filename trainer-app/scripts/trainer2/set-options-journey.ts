import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { expect as baseExpect, type Page } from '@playwright/test';
import type { PrismaClient } from '@prisma/client';
import { createDraft, readDraft } from '../../src/lib/api/trainer2/planning';
import { activatePlan } from '../../src/lib/api/trainer2/activation';
import { startOccurrence, readExecution, readNextWorkout } from '../../src/lib/api/trainer2/execution';
import { skipOccurrence } from '../../src/lib/api/trainer2/skip-occurrence';
import { advanceWeek } from '../../src/lib/api/trainer2/advance-week';
import { finishExecution } from '../../src/lib/api/trainer2/workout-finish';
import { executionPositions } from '../../src/lib/engine/trainer2/execution-targets';
import { reviewedResults } from '../../src/lib/trainer2-contracts/workout-finish';
import { acceptedFixtureResult as accepted } from '../../src/lib/operations/trainer2-fixture';

import { createHypertrophyPlan, expandWorkoutDefaults, newRow } from '../../src/lib/engine/trainer2/plan-builder';
import { catalog, catalogExercise } from '../../src/lib/engine/trainer2/catalog';
import { previewExerciseSwap, swapExercise } from '../../src/lib/api/trainer2/exercise-swap';

const expect = baseExpect.configure({ timeout: 30_000 });
// Runs only inside the existing disposable logger fixture, never against user data.
export async function setOptionsJourney({ page, base, artifact, planId: previousPlanId, db, reader, principal, pass }: {
  page: Page; base: string; artifact: string; planId: string; db: PrismaClient; reader: PrismaClient;
  principal: { accountId: string; sessionId: string }; pass: (message: string) => void;
}) {
  const envelope = () => ({ schemaVersion: 1, actionId: randomUUID(), deviceId: randomUUID(), originatingAccountId: principal.accountId, ownershipEpoch: 0, dependsOn: [] });
  // Resolve the earlier synthetic fixture through public owners before activation.
  for (let i = 0; i < 30; i++) {
    const next = await readNextWorkout(reader, principal, previousPlanId);
    if (next.lifecycle === 'Completed') break;
    if (next.occurrence) accepted(await skipOccurrence(db, principal, { ...envelope(), commandType: 'SkipOccurrence', target: { planId: previousPlanId, occurrenceId: next.occurrence.id }, expected: { planRevisionId: next.revisionId, acceptedSequence: next.acceptedSequence }, intent: {} }));
    else accepted(await advanceWeek(db, principal, { ...envelope(), commandType: 'AdvanceWeek', target: { planId: previousPlanId }, expected: { planRevisionId: next.revisionId, acceptedSequence: next.acceptedSequence, weekIndex: next.week.index, firstOccurrenceId: next.week.firstOccurrenceId }, intent: {} }));
  }
  const stageId = randomUUID(), planId = randomUUID();
  const intent = { schemaVersion: 1, progression: { version: 1, mode: 'plannedPrescriptions', scope: 'wholePlan', parameters: {} }, name: 'Remember calf raise options', endpoint: 'endOfOrderedOccurrences', stages: [{ id: stageId, name: 'Training' }], occurrences: [0, 1].map(i => ({ id: randomUUID(), stageId, name: `Workout ${i + 1}`, positions: [{ id: randomUUID(), exercise: { kind: 'authoredDescription', name: 'Standing calf raise (machine/load to calibrate)', variation: 'Standing' }, targets: [0, 1, 2].map(() => ({ id: randomUUID(), classification: 'working', required: true, reps: { min: 10, max: 15, basis: 'total' }, measurement: null, rir: '3', restSeconds: '120' })) }] })) };

  const movement = (key: string) => catalogExercise(catalog.find(e => e.id === key)!);
  const lowerOccurrence = (name: string, key: string) => ({ id: randomUUID(), stageId, name,
    positions: [{ id: randomUUID(), exercise: movement(key), targets: Array.from({ length: 2 }, () => ({
      id: randomUUID(), classification: 'working', required: true, reps: { min: 8, max: 12, basis: 'total' },
      measurement: null, rir: '3', restSeconds: '120',
    })) }] });
  const occurrences = [...intent.occurrences, lowerOccurrence('Lower A', 't2:barbell-romanian-deadlift'),
    lowerOccurrence('Lower B', 't2:45-degree-back-extension')];
  accepted(await createDraft(db, principal, { ...envelope(), commandType: 'CreateDraft', target: { planId }, expected: {}, intent: { ...intent, occurrences } }));
  const head = (await readDraft(reader, principal, planId))!;
  assert.deepEqual(head.review.issues, [], 'Authored options fixture must be executable');
  accepted(await activatePlan(db, principal, { ...envelope(), commandType: 'ActivatePlan', target: { planId }, expected: { planRevisionId: head.revisionId }, intent: { reviewed: head.activation } }));
  const start = async (index: number) => accepted(await startOccurrence(db, principal, { ...envelope(), commandType: 'StartOccurrence', target: { planId, occurrenceId: occurrences[index].id }, expected: { planRevisionId: head.revisionId, instructionEpoch: 0 }, intent: {} }));
  const first = await start(0);
  await page.goto(`${base}/trainer2/dev/executions/${first.executionId}`);
  const active = page.getByRole('region', { name: 'Active set' });
  await page.getByText('Set options', { exact: true }).click();
  await page.getByLabel('Set 1 actual load type').selectOption('externalLoad');
  await page.getByLabel('Set 1 load basis').selectOption('machineDisplayed');
  await active.getByLabel('Set 1 Actual reps', { exact: true }).fill('12');
  await active.getByRole('button', { name: 'Log set', exact: true }).click();
  await expect(active.getByLabel('Set 2 Actual load', { exact: true })).toHaveValue('');
  await page.reload();
  await expect(active.getByLabel('Set 2 Actual load', { exact: true })).toHaveValue('');
  await active.getByLabel('Set 2 Actual load', { exact: true }).fill('100');
  await active.getByRole('button', { name: 'Log set', exact: true }).click();
  await expect(active.getByLabel('Set 3 Actual load', { exact: true })).toHaveValue('100');
  await page.getByText('Set options', { exact: true }).click();
  await page.getByLabel('Set 3 load basis').selectOption('machineAddedPlatesTotal');
  const logged = page.waitForResponse(r => r.url().endsWith('/api/trainer2/executions/results') && r.request().method() === 'POST');
  await active.getByRole('button', { name: 'Log set', exact: true }).click();
  assert((await logged).ok());
  await expect(active.getByRole('heading', { name: 'Ready to finish' })).toBeVisible();
  const before = (await readExecution(reader, principal, first.executionId))!;
  const firstResult = before.results.find(r => r.targetId === executionPositions(before)[0].targets[0].id)!;
  assert.equal(firstResult.result?.measurement, null);
  assert.equal(firstResult.result?.loggingOptions?.convention, 'machineDisplayed');
  accepted(await finishExecution(db, principal, { ...envelope(), commandType: 'FinishExecution', target: { executionId: first.executionId }, expected: reviewedResults(before), intent: { acknowledgeUnrecorded: true } }));
  const second = await start(1);
  await page.goto(`${base}/trainer2/dev/executions/${second.executionId}`);
  await expect(active).toContainText('Total plates added (lb)');
  await expect(active.getByLabel('Set 1 Actual load', { exact: true })).toHaveValue('');
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.screenshot({ path: resolve(artifact, `remembered-set-options-${width}.png`), fullPage: true });
  }
  assert.deepEqual((await readExecution(reader, principal, first.executionId))!.results, before.results);
  pass('Authored calf options survive blank-weight log, next sets, reload, intentional basis change and next workout; original results unchanged');

  // Reproduce a historical legacy swap and open History on the new catalog entry in the next workout.
  const close = async (executionId: string) => {
    const execution = (await readExecution(reader, principal, executionId))!;
    accepted(await finishExecution(db, principal, { ...envelope(), commandType: 'FinishExecution',
      target: { executionId }, expected: reviewedResults(execution), intent: { acknowledgeUnrecorded: true } }));
  };
  await close(second.executionId);
  const lowerA = await start(2);
  const lowerABefore = (await readExecution(reader, principal, lowerA.executionId))!;
  const target = { executionId: lowerA.executionId, positionId: executionPositions(lowerABefore)[0].id };
  const legacySwap = { restoreOriginal: false, catalogId: 't2:bodyweight-45-degree-back-extension' };
  const preview = await reader.$transaction(tx => previewExerciseSwap(tx, principal, { ...target, intent: legacySwap }));
  accepted(await swapExercise(db, principal, { ...envelope(), commandType: 'SwapExercise', target,
    expected: { contentHash: preview.contentHash, assignment: preview.assignment, instructionEpoch: preview.instructionEpoch,
      effectiveHash: preview.effectiveHash }, intent: legacySwap }));
  await page.goto(`${base}/trainer2/dev/executions/${lowerA.executionId}`);
  await expect(active.getByRole('heading', { name: 'Bodyweight 45-Degree Back Extension', exact: true })).toBeVisible();
  for (const set of [1, 2]) {
    await active.getByLabel(`Set ${set} Actual reps`, { exact: true }).fill('10');
    await active.getByRole('button', { name: 'Log set', exact: true }).click();
  }
  await expect(active.getByRole('heading', { name: 'Ready to finish' })).toBeVisible();
  const prior = (await readExecution(reader, principal, lowerA.executionId))!;
  assert.equal(prior.results.length, 2);
  for (const result of prior.results) {
    assert.equal(result.assignment?.version, 1);
    assert.deepEqual(result.result?.measurement, { kind: 'bodyweight', convention: 'bodyweightOnly' });
  }
  await close(lowerA.executionId);
  const lowerB = await start(3);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${base}/trainer2/dev/executions/${lowerB.executionId}`);
  await expect(active.getByRole('heading', { name: '45-Degree Back Extension', exact: true })).toBeVisible();
  await active.getByRole('button', { name: 'History', exact: true }).click();
  const history = page.getByRole('dialog', { name: 'Exercise history' });
  const table = history.getByRole('table', { name: /Results for Lower A/ });
  await expect(table.getByRole('row')).toHaveCount(3);
  for (const number of [1, 2]) {
    const row = table.getByRole('row').filter({ has: page.getByRole('rowheader', { name: String(number), exact: true }) });
    await expect(row.getByRole('cell', { name: 'Bodyweight', exact: true })).toBeVisible();
    await expect(row.getByRole('cell', { name: '10', exact: true })).toBeVisible();
  }
  await expect(history.getByRole('link', { name: 'View source workout', exact: true })).toHaveAttribute('href', `/trainer2/dev/executions/${lowerA.executionId}`);
  await page.screenshot({ path: resolve(artifact, 'legacy-swap-history-390.png'), fullPage: false });
  assert.deepEqual((await readExecution(reader, principal, lowerA.executionId))!.results, prior.results);
  pass('Lower B History shows both unchanged bodyweight sets from the finished Lower A Romanian deadlift legacy swap');
  await history.getByRole('button', { name: 'Close history', exact: true }).click();
  await close(lowerB.executionId);
  // Finishing the last workout does not complete the program. Close the final
  // week through the same command as the app before activating the next fixture.
  const finalWeek = await readNextWorkout(reader, principal, planId);
  if (finalWeek.lifecycle !== 'Completed') {
    assert(finalWeek.week.final && finalWeek.week.ready, 'Earlier fixture is ready to complete');
    accepted(await advanceWeek(db, principal, { ...envelope(), commandType: 'AdvanceWeek', target: { planId },
      expected: { planRevisionId: finalWeek.revisionId, acceptedSequence: finalWeek.acceptedSequence,
        weekIndex: finalWeek.week.index, firstOccurrenceId: finalWeek.week.firstOccurrenceId }, intent: {} }));
  }
  assert.equal((await readNextWorkout(reader, principal, planId)).lifecycle, 'Completed');

  // Builder row keys persist between weeks even though each position and target
  // gets a fresh ID. This is the actual setup used by custom recurring exercises.
  const calfPlanId = randomUUID(), calfName = 'Standing calf raise (machine/load to calibrate)';
  const template = createHypertrophyPlan(randomUUID, true);
  template.name = 'Recurring custom exercise history fixture';
  template.builder!.workouts.forEach(workout => {
    const row = newRow(calfName, randomUUID);
    row.prescription.reps = { min: 10, max: 15, basis: 'total' };
    workout.rows = [row];
  });
  const calfPlan = expandWorkoutDefaults(template, randomUUID);
  accepted(await createDraft(db, principal, { ...envelope(), commandType: 'CreateDraft', target: { planId: calfPlanId }, expected: {}, intent: calfPlan }));
  const calfHead = (await readDraft(reader, principal, calfPlanId))!;
  assert.deepEqual(calfHead.review.issues, []);
  accepted(await activatePlan(db, principal, { ...envelope(), commandType: 'ActivatePlan', target: { planId: calfPlanId },
    expected: { planRevisionId: calfHead.revisionId }, intent: { reviewed: calfHead.activation } }));
  const startCalf = async (index: number) => accepted(await startOccurrence(db, principal, { ...envelope(), commandType: 'StartOccurrence',
    target: { planId: calfPlanId, occurrenceId: calfPlan.occurrences[index].id },
    expected: { planRevisionId: calfHead.revisionId, instructionEpoch: 0 }, intent: {} }));
  const calfWeekOne = await startCalf(0);
  await page.goto(`${base}/trainer2/dev/executions/${calfWeekOne.executionId}`);
  await page.getByText('Set options', { exact: true }).click();
  await page.getByLabel('Set 1 actual load type').selectOption('externalLoad');
  await page.getByLabel('Set 1 load basis').selectOption('smithPlatesTotal');
  for (const set of [1, 2, 3]) {
    await active.getByLabel(`Set ${set} Actual reps`, { exact: true }).fill('15');
    await active.getByLabel(`Set ${set} Actual load`, { exact: true }).fill('130');
    await active.getByRole('button', { name: 'Log set', exact: true }).click();
  }
  await expect(active.getByRole('heading', { name: 'Ready to finish' })).toBeVisible();
  const previousCalf = (await readExecution(reader, principal, calfWeekOne.executionId))!;
  await close(calfWeekOne.executionId);
  for (let i = 1; i < 4; i++) {
    const next = await readNextWorkout(reader, principal, calfPlanId);
    assert.equal(next.occurrence?.id, calfPlan.occurrences[i].id);
    accepted(await skipOccurrence(db, principal, { ...envelope(), commandType: 'SkipOccurrence',
      target: { planId: calfPlanId, occurrenceId: next.occurrence!.id },
      expected: { planRevisionId: next.revisionId, acceptedSequence: next.acceptedSequence }, intent: {} }));
  }
  const next = await readNextWorkout(reader, principal, calfPlanId);
  accepted(await advanceWeek(db, principal, { ...envelope(), commandType: 'AdvanceWeek', target: { planId: calfPlanId },
    expected: { planRevisionId: next.revisionId, acceptedSequence: next.acceptedSequence, weekIndex: next.week.index,
      firstOccurrenceId: next.week.firstOccurrenceId }, intent: {} }));
  const calfWeekTwo = await startCalf(4);
  await page.goto(`${base}/trainer2/dev/executions/${calfWeekTwo.executionId}`);
  await expect(active.getByLabel('Set 1 Actual load', { exact: true })).toHaveValue('130');
  await expect(active.getByLabel('Set 1 Actual reps', { exact: true })).toHaveValue('');
  await expect(active.getByText(/Last compatible working load:/)).toContainText('130 lb');
  await page.screenshot({ path: resolve(artifact, 'custom-starting-load-390.png'), fullPage: false });
  await active.getByRole('button', { name: 'History', exact: true }).click();
  const calfTable = page.getByRole('dialog', { name: 'Exercise history' }).getByRole('table', { name: /Results for Lower A/ });
  await expect(calfTable.getByRole('row')).toHaveCount(4);
  await expect(calfTable.getByRole('cell', { name: /130 lb/ })).toHaveCount(3);
  await page.screenshot({ path: resolve(artifact, 'custom-exercise-history-390.png'), fullPage: false });
  assert.deepEqual((await readExecution(reader, principal, calfWeekOne.executionId))!.results, previousCalf.results);
  pass('Week 2 custom calf raise uses the same-program Smith reference: 130 lb prefill and all three Week 1 sets visible');

}
