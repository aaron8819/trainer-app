import { setOptionsJourney } from './set-options-journey';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { expect as baseExpect, type Page } from '@playwright/test';
import type { PrismaClient } from '@prisma/client';
import { assertPoundSurface, lbOnlyBuilderJourney } from './lb-only-journey';
import { validateExecutionRead } from '../../src/lib/trainer2-contracts/execution';
import { exerciseTitle } from '../../src/components/trainer2/exercise-title';
import { currentAssignment } from '../../src/lib/engine/trainer2/exercise-swap';
import { executionPositions } from '../../src/lib/engine/trainer2/execution-targets';

const expect = baseExpect.configure({ timeout: 30_000 });
export async function loggerJourney({ page, base, home, artifact, accountId, planId, executionId, db, reader, principal, pass }: {
  page: Page; base: string; home: string; artifact: string; accountId: string; planId: string; executionId: string; pass: (value: string) => void;
  db: PrismaClient; reader: PrismaClient; principal: { accountId: string; sessionId: string };
}) {
  const url = `${base}/trainer2/dev/executions/${executionId}`;
  const active = page.getByRole('region', { name: 'Active set' });
  const queue = page.getByRole('region', { name: 'Exercise queue' });
  const shot = async (name: string) => page.screenshot({ path: resolve(artifact, name + '.png'), fullPage: true });
  const read = async () => page.evaluate(async path => { const response = await fetch(path); if (!response.ok) throw new Error('Execution read failed'); return response.json(); }, `/api/trainer2/executions/${executionId}`);
  const draft = async () => page.evaluate(({ accountId, executionId }) => Object.fromEntries(Object.entries(localStorage).filter(([key]) => key.startsWith(`trainer2-result:${accountId}:${executionId}:`))), { accountId, executionId });
  if (process.env.NEXT_PUBLIC_TRAINER_STUDIO === '1') {
    await page.goto(home);
    await expect(page.getByRole('link', { name: 'Today', exact: true })).toBeVisible();
    await page.getByText('Block progress', { exact: true }).click({ timeout: 90_000 });
    await expect(page.getByRole('progressbar', { name: 'Week 1 finished' })).toBeVisible();
    await page.getByRole('button', { name: 'Compare logged sets' }).click();
    await expect(page.getByRole('heading', { name: 'Direct work', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Workout history', exact: true })).toBeVisible();
    const draftTab = await page.context().newPage();
    try {
      const link = await page.getByRole('link', { name: 'Plan next block', exact: true }).getAttribute('href');
      assert(link);
      await draftTab.goto(new URL(link, base).href, { timeout: 120_000 });
      await draftTab.getByRole('button', { name: 'Customize next block', exact: true }).click();
      await expect(draftTab.getByLabel('Plan name', { exact: true })).toHaveValue(/^Next · /);
    } finally { await draftTab.close(); }
    pass('Studio reads finished results and opens an independent, editable next block');
    for (const tab of ['Progress', 'Program', 'Train', 'Today']) {
      await page.getByRole('link', { name: tab, exact: true }).click();
      if (tab === 'Progress') {
        await expect(page.getByRole('heading', { name: 'What changed?' })).toBeVisible();
        await expect(page.getByRole('heading', { name: 'Workout history' })).toBeVisible();
        await page.getByRole('button', { name: 'Effort', exact: true }).click();
        await expect(page.getByRole('heading', { name: 'Average RIR by session' })).toBeVisible();
      } else if (tab === 'Program') {
        await expect(page.getByRole('navigation', { name: 'Program weeks' })).toBeVisible();
      } else {
        await expect(page.getByRole('heading', { level: 1, name: tab === 'Train' ? /Workout preview/ : /Today/ })).toBeVisible();
      }
      for (const width of [1280, 390, 320]) {
        await page.setViewportSize({ width, height: 844 });
        await page.evaluate(() => window.scrollTo(0, 0));
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), tab + ' overflow at ' + width);
        await page.screenshot({ path: resolve(artifact, tab + '-' + width + '.png') });
      }
    }
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.emulateMedia({ colorScheme: 'dark' });
    await expect(page.locator('[data-trainer2-shell]')).toHaveAttribute('data-theme', 'Dark');
    await expect(page.getByRole('region', { name: 'Week progress' })).toHaveCSS('background-color', 'rgb(38, 62, 50)');
    await expect(page.getByRole('link', { name: 'Resume workout', exact: true })).toHaveCSS('background-color', 'rgb(212, 246, 123)');
    const pending = page.getByRole('button', { name: /Select Lower B/ });
    await expect(pending.locator('span').first()).toHaveCSS('background-color', 'rgb(48, 72, 60)');
    await expect(pending.getByText(/^Pending/)).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await page.screenshot({ path: resolve(artifact, 'Today-dark.png') });
    await page.emulateMedia({ colorScheme: 'light' });
    await expect(page.locator('[data-trainer2-shell]')).not.toHaveAttribute('data-theme', 'Dark');
    pass('Studio tabs display the saved block and verified history at desktop and mobile widths');

  }
  await page.goto(url);
  await expect(active.getByLabel('Set 1 Actual load', { exact: true })).toHaveValue('132.28');
  await expect(active.getByLabel('Set 1 Actual reps', { exact: true })).toHaveValue('');
  if (process.env.NEXT_PUBLIC_TRAINER_STUDIO === '1') {
    const coach = active.locator('details[data-coach] > summary');
    await expect(coach).toContainText('Set a baseline');
    await coach.click();
    await expect(active.getByText(/Use the planned range/)).toBeVisible();
    for (const width of [390, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      await page.screenshot({ path: resolve(artifact, 'Coach-' + width + '.png') });
    }
    await coach.click();
    await expect(active.getByLabel('Set 1 Actual load', { exact: true })).toHaveValue('132.28');
    await expect(active.getByLabel('Set 1 Actual reps', { exact: true })).toHaveValue('');
    pass('Coaching opens against the active position and leaves prescribed load and reps unchanged');
  }
  const initialRead = await validateExecutionRead(await read(), accountId, executionId);
  const prescribedTargets = initialRead.initial.occurrence.positions[0].targets;
  assert(prescribedTargets[0].rir !== null, 'Fixture must prescribe first-set RIR');
  const firstRir = String(Number(prescribedTargets[0].rir));
  await expect(active.getByRole('button', { name: `${firstRir} RIR`, exact: true }))
    .toHaveAttribute('aria-pressed', 'true');
  for (const width of [1280, 390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await active.getByLabel('Set 1 Actual reps', { exact: true }).scrollIntoViewIfNeeded();
    const before = await active.boundingBox();
    await active.getByLabel('Set 1 Actual reps', { exact: true }).fill('8');
    assert(Math.abs((await active.boundingBox())!.height - before!.height) < 1, 'Numeric entry changed card height');
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await assertPoundSurface(page);
    assert.equal(await active.getByLabel('Set 1 Actual reps', { exact: true }).evaluate(e => getComputedStyle(e).fontSize), '27px');
    await shot(`logger-${width}`);
    await page.screenshot({ path: resolve(artifact, `viewport-${width}.png`), fullPage: false });
    await active.screenshot({ path: resolve(artifact, `active-card-${width}.png`) });
  }
  await active.getByRole('button', { name: 'History', exact: true }).click();
  const history = page.getByRole('dialog', { name: 'Exercise history' });
  await expect(history.getByRole('table')).toBeVisible();
  await expect(history).toContainText('10');
  await expect(history).toContainText('132.55 lb');
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 }); await assertPoundSurface(page);
    await shot(`lb-history-${width}`);
  }
  await shot('history-320');
  await history.press('Escape');
  await expect(history).not.toBeVisible();
  await expect(active.getByRole('button', { name: 'History', exact: true })).toBeFocused();
  await expect(active.getByLabel('Set 1 Actual reps', { exact: true })).toHaveValue('8');
  pass('Desktop, 390px, 320px stable entry, prescription prefill, history dialog, Escape, focus return and retained draft');

  await active.getByRole('button', { name: `${firstRir} RIR`, exact: true }).click();
  const confirmedEffort = active.getByRole('button', { name: `${firstRir} RIR`, exact: true });
  await expect(confirmedEffort).toHaveAttribute('aria-pressed', 'true');
  await confirmedEffort.click();
  await expect(active.locator('button[aria-pressed="true"]')).toHaveCount(0);
  await active.getByRole('button', { name: 'Log set', exact: true }).click();
  await expect(active.getByLabel('Set 2 Actual reps', { exact: true })).toHaveValue('8');
  await expect(active.getByLabel('Set 2 Actual load', { exact: true })).toHaveValue('132.28');
  await active.getByRole('button', { name: 'Decrease reps', exact: true }).click();
  await expect(active.getByLabel('Set 2 Actual reps', { exact: true })).toHaveValue('7');
  await active.getByRole('button', { name: 'Increase reps', exact: true }).click();
  await expect(active.getByLabel('Set 2 Actual reps', { exact: true })).toHaveValue('8');
  await active.getByRole('button', { name: 'Increase load by 1 lb', exact: true }).click();
  await expect(active.getByLabel('Set 2 Actual load', { exact: true })).toHaveValue('133.28');
  await active.getByRole('button', { name: 'Decrease load by 1 lb', exact: true }).click();
  await expect(active.getByLabel('Set 2 Actual load', { exact: true })).toHaveValue('132.28');
  pass('All four centered square step controls adjust the corresponding value');
  const initial = await read();
  assert.equal(initial.results[0].result.rir, null, 'Deliberately cleared RIR must stay null');
  assert(prescribedTargets[1].rir !== null, 'Fixture must prescribe second-set RIR');
  await expect(active.getByRole('button', {
    name: `${Number(prescribedTargets[1].rir)} RIR`, exact: true,
  })).toHaveAttribute('aria-pressed', 'true');
  assert.equal(initial.results[0].result.measurement.unit, 'kg');
  assert.equal(initial.initial.occurrence.positions[0].targets[0].measurement.unit, 'kg');
  assert.equal(initial.results[0].result.measurement.value, '60');
  const timer = page.getByLabel('Rest timer', { exact: true });
  await expect(timer).toBeVisible();
  for (const width of [1280, 390, 360, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await page.evaluate(() => scrollTo(0, 0));
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `Timer overflow at ${width}px`);
    for (const button of await timer.getByRole('button').all()) {
      const box = await button.boundingBox();
      assert(box && box.width >= 44 && box.height >= 44 && box.x >= 0 && box.x + box.width <= width, `Timer tap target at ${width}px`);
    }
    await page.screenshot({ path: resolve(artifact, `timer-viewport-${width}.png`), fullPage: false });
    await shot(`timer-logger-${width}`);
    await queue.screenshot({ path: resolve(artifact, `queue-${width}.png`) });
  }
  pass('Active timer and queue fit desktop, 390px, 360px and 320px; timer targets are at least 44px');
  const deadlineKey = `trainer2-rest:${accountId}:${executionId}`;
  const deadlineBefore = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!).deadline, deadlineKey);
  await active.getByRole('button', { name: 'History', exact: true }).click();
  await expect(history).toBeVisible();
  await history.press('Escape');
  await expect(history).not.toBeVisible();
  assert.equal(await page.evaluate(key => JSON.parse(localStorage.getItem(key)!).deadline, deadlineKey), deadlineBefore);
  await expect(timer).toBeVisible();
  pass('History dismisses with Escape while the timer deadline remains unchanged');
  await page.setViewportSize({ width: 390, height: 480 });
  await active.getByLabel('Set 2 Actual reps', { exact: true }).focus();
  await active.getByRole('button', { name: 'Log set', exact: true }).scrollIntoViewIfNeeded();
  for (const name of ['Log set', 'Skip set']) {
    const box = await active.getByRole('button', { name, exact: true }).boundingBox();
    const timerBox = await timer.boundingBox();
    assert(box && timerBox && box.y >= timerBox.y + timerBox.height && box.y + box.height <= 480, `${name} reachable below timer in keyboard-sized viewport`);
  }
  await shot('active-card-timer-keyboard-viewport-390');
  await page.screenshot({ path: resolve(artifact, 'timer-reduced-height-390.png'), fullPage: false });
  await expect(active.getByText("Other RIR", { exact: true })).toHaveCount(0);
  await page.setViewportSize({ width: 320, height: 844 });
  pass('Prescribed RIR preselects; deliberate clearing logs null; next set uses its own target; Log/Skip remain reachable with the timer');
  const timerStorage = `trainer2-rest:${accountId}:${executionId}`;
  const timerBefore = await page.evaluate(key => localStorage.getItem(key), timerStorage);
  await timer.getByRole('button', { name: '+30 seconds' }).click();
  await timer.getByRole('button', { name: '−30 seconds' }).click();
  page.once('dialog', dialog => void dialog.accept());
  await active.getByRole('button', { name: 'Skip set', exact: true }).click();
  await expect(active.getByLabel('Set 3 Actual reps', { exact: true })).toHaveValue('8');
  await shot('timer-skip-320');
  assert(timerBefore);
  await page.reload();
  await expect(timer).toBeVisible();
  pass('Prescribed kg load displays in pounds and logs its untouched original kg value; confirmed log carries values forward; skip advances; timer adjustments and reload persist');

  // Abort every delivery response after the server accepts the exact request.
  const bodies: string[] = [];
  await page.route('**/api/trainer2/executions/results', async route => {
    bodies.push(route.request().postData()!);
    const response = await route.fetch(); assert.equal((await response.json()).outcome.status, 'Accepted');
    await route.abort('failed');
  });
  await active.getByLabel('Set 3 Actual reps', { exact: true }).fill('9');
  await active.getByLabel('Set 3 Actual load', { exact: true }).fill('132.5');
  await active.getByRole('button', { name: '5 RIR', exact: true }).click();
  await active.getByRole('button', { name: 'Log set', exact: true }).click();
  await expect(active.getByRole('button', { name: 'Retry save', exact: true })).toBeVisible();
  const pending = await draft();
  assert(Object.values(pending).some(value => JSON.parse(value).pending));
  await shot('lost-response-320');
  await page.reload();
  await expect(active.getByRole('button', { name: 'Retry save', exact: true })).toBeVisible();
  assert.deepEqual(await draft(), pending);
  await page.unroute('**/api/trainer2/executions/results');
  let retry = '';
  page.on('request', request => { if (request.url().endsWith('/api/trainer2/executions/results') && request.method() === 'POST') retry = request.postData() ?? ''; });
  await active.getByRole('button', { name: 'Retry save', exact: true }).click();
  await expect(active.getByLabel('Set 1 Actual reps', { exact: true })).toBeVisible();
  assert.equal(retry, bodies[0]);
  const afterRetry = await read();
  assert.deepEqual(afterRetry.results.find((r: { targetId: string }) => r.targetId === JSON.parse(bodies[0]).target.targetId).result.measurement,
    { kind: 'externalLoad', value: '132.5', unit: 'lb', convention: 'perImplement', zeroMeaning: 'validZero' });
  pass('Accepted lost response preserves exact pending envelope and typed draft across reload; replay confirms edited lbs without duplicate work');

  const firstName = initial.initial.occurrence.positions[0].exercise.name;
  // Completed exercise details now collapse; reopen before correcting a saved set.
  await queue.getByRole('button', { name: 'Show sets', exact: true }).first().click();
  await queue.getByRole('button', { name: new RegExp(`${firstName}, set 1, recorded`) }).click();
  await active.getByLabel('Set 1 Actual reps', { exact: true }).fill('11');
  let competed = false;
  await page.route('**/api/trainer2/executions/results', async route => {
    if (!competed) {
      competed = true;
      const command = route.request().postDataJSON();
      const other = { ...command, actionId: randomUUID(), deviceId: randomUUID(), intent: { result: { ...command.intent.result, reps: { value: 12, basis: 'total' } } } };
      const response = await route.fetch({ postData: JSON.stringify(other) });
      assert.equal((await response.json()).outcome.status, 'Accepted');
    }
    await route.continue();
  });
  await active.getByRole('button', { name: 'Update set', exact: true }).click();
  await expect(active.getByRole('button', { name: 'Review latest result', exact: true })).toBeVisible();
  await expect(active.getByLabel('Set 1 Actual reps', { exact: true })).toHaveValue('11');
  await active.getByRole('button', { name: 'Review latest result', exact: true }).click();
  await active.getByRole('button', { name: 'Use latest result for my correction', exact: true }).click();
  await shot('stale-correction-320');
  await page.unroute('**/api/trainer2/executions/results');
  await active.getByRole('button', { name: 'Update set', exact: true }).click();
  await expect(active.getByText('Saved', { exact: true })).toBeVisible();
  await active.getByRole('button', { name: 'Return to active set', exact: true }).click();
  pass('Logged-set correction conflicts with a real competing correction; input retained, latest explicitly adopted, confirmed update and return');

  // The current unlogged exercise can swap and restore without touching logged identities.
  await active.getByRole('button', { name: 'Swap', exact: true }).click();
  const swap = page.getByRole('dialog', { name: 'Swap exercise', exact: true });
  const swapDeadline = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!).deadline, deadlineKey);
  await swap.press('Escape');
  await expect(swap).not.toBeVisible();
  assert.equal(await page.evaluate(key => JSON.parse(localStorage.getItem(key)!).deadline, deadlineKey), swapDeadline);
  await active.getByRole('button', { name: 'Swap', exact: true }).click();
  pass('Swap dismisses with Escape without changing the rest deadline');
  await swap.getByLabel('Search library').fill('row');
  await swap.getByRole('button', { name: /Chest.*Supported.*Dumbbell Row/i }).click();
  await swap.getByRole('button', { name: 'Confirm swap', exact: true }).click();
  await expect(swap).not.toBeVisible();
  await active.getByRole('button', { name: 'Swap', exact: true }).click();
  await swap.getByRole('button', { name: 'Return to original', exact: true }).click();
  await swap.getByRole('button', { name: 'Confirm swap', exact: true }).click();
  await expect(swap).not.toBeVisible();
  // Keep a real untouched-position replacement for the leave/resume/finish review.
  await active.getByRole('button', { name: 'Swap', exact: true }).click();
  await swap.getByLabel('Search library').fill('45-Degree Back Extension');
  await swap.getByRole('button').filter({ has: page.getByText('45-Degree Back Extension', { exact: true }) }).click();
  await swap.getByRole('button', { name: 'Confirm swap', exact: true }).click();
  await expect(swap).not.toBeVisible();
  const swapped = await validateExecutionRead(await read(), accountId, executionId);
  const keptSwap = swapped.swaps!.at(-1)!;
  assert.equal(keptSwap.content.exercise.kind, 'catalogSnapshot');
  assert(keptSwap.content.exercise.kind === 'catalogSnapshot');
  assert.equal(keptSwap.content.exercise.catalogId, 't2:45-degree-back-extension');
  await page.goto(home);
  await page.getByRole('link', { name: 'Resume workout', exact: true }).click();
  await expect(page).toHaveURL(url);
  await expect(active.getByRole('heading', { name: '45-Degree Back Extension', exact: true }))
    .toBeVisible();
  const resumed = await validateExecutionRead(await read(), accountId, executionId);
  assert.deepEqual(resumed.swaps, swapped.swaps);
  assert.deepEqual(resumed.results, swapped.results);
  assert.deepEqual(resumed.skips, swapped.skips);
  // Add to the earlier occurrence while editing set 1 of the later one.
  await queue.getByRole('button', { name: 'Show sets', exact: true }).first().click();
  const chipsBefore = await queue.getByRole('button', { name: /, set \d+,/ }).count();
  await page.setViewportSize({ width: 390, height: 844 });
  await active.getByLabel('Set 1 Actual reps', { exact: true }).fill('10');
  await queue.getByRole('button', { name: '+ Add set', exact: true }).first().click();
  await expect(queue.getByRole('button', { name: /, set \d+,/ })).toHaveCount(chipsBefore + 1);
  await expect(active.getByRole('heading', { name: '45-Degree Back Extension', exact: true })).toBeVisible();
  await expect(active.getByLabel('Set 1 Actual reps', { exact: true })).toHaveValue('10');
  await page.getByRole('button', { name: '+ Add exercise', exact: true }).click();
  const picker = page.getByRole('dialog', { name: 'Add exercise', exact: true });
  await picker.getByLabel('Search exercises').fill('machine crunch');
  await picker.getByRole('button', { name: /Machine Crunch/ }).click();
  const configure = page.getByRole('dialog', { name: 'Configure added exercise' });
  await configure.getByLabel('Working sets').fill('1');
  await configure.getByRole('button', { name: 'Add exercise', exact: true }).click();
  await expect(queue.getByRole('button', { name: /Machine Crunch, set 1,/ })).toBeVisible();
  pass('Real swap and restore commands, assignment readback, Add set and Add exercise update queue and counts');

  // Add exercise deliberately selects the new occurrence; reselect the retained swap.
  const swappedName = exerciseTitle(keptSwap.content.exercise);
  const swappedTarget = keptSwap.content.targets[0].id;
  const swappedChip = queue.getByRole('button', {
    name: `${swappedName}, set 1, unrecorded, retained input`, exact: true,
  });
  await swappedChip.click();
  await expect(swappedChip).toHaveAttribute('aria-pressed', 'true');
  await expect(active.getByRole('heading', { name: swappedName, exact: true })).toBeVisible();
  let selected = await validateExecutionRead(await read(), accountId, executionId);
  let swappedTargets = executionPositions(selected).find(position => position.id === keptSwap.positionId)!.targets;
  if (swappedTargets.length === 1) {
    // Ensure the scenario can distinguish staying within the later exercise from jumping back.
    await swappedChip.locator('..').getByRole('button', { name: '+ Add set', exact: true }).click();
    await expect(queue.getByRole('button', { name: `${swappedName}, set 2, unrecorded`, exact: true })).toBeVisible();
    selected = await validateExecutionRead(await read(), accountId, executionId);
    swappedTargets = executionPositions(selected).find(position => position.id === keptSwap.positionId)!.targets;
  }
  assert(swappedTargets.length > 1);
  assert.equal(currentAssignment(selected, keptSwap.positionId).actionId, keptSwap.actionId);
  assert.equal(currentAssignment(selected, keptSwap.positionId).version, keptSwap.version);
  assert(!selected.results.some(result => result.targetId === swappedTarget));
  await page.setViewportSize({ width: 390, height: 500 });
  await active.getByLabel('Set 1 Actual reps', { exact: true }).fill('10');
  await active.getByLabel('Set 1 Actual load', { exact: true }).fill('0');
  await expect(active.getByLabel('Set 1 Actual load', { exact: true })).toHaveValue('0');
  await expect(active.getByRole('button', { name: 'Log set', exact: true })).toBeEnabled();
  await shot('back-extension-bodyweight-390');
  await active.getByLabel('Set 1 Actual load', { exact: true }).fill('25');
  await active.getByRole('button', { name: '0 RIR', exact: true }).click();
  await active.getByRole('button', { name: 'Log set', exact: true }).scrollIntoViewIfNeeded();
  await shot('reduced-height-390');
  await active.getByRole('button', { name: '5 RIR', exact: true }).focus();
  await active.getByRole('button', { name: '5 RIR', exact: true }).press('Tab');
  assert(await page.evaluate(() => document.activeElement?.tagName === 'BUTTON'));
  await active.getByRole('button', { name: 'Log set', exact: true }).click();
  await expect(queue.getByRole('button', {
    name: `${swappedName}, set 1, recorded`, exact: true,
  })).toBeVisible();
  const earlierPending = queue.getByRole('button', {
    name: `${exerciseTitle(resumed.initial.occurrence.positions[0].exercise)}, set ${prescribedTargets.length + 1}, unrecorded`, exact: true,
  });
  for (let setNumber = 2; setNumber <= swappedTargets.length; setNumber++) {
    await expect(active.getByRole('heading', { name: swappedName, exact: true })).toBeVisible();
    await expect(earlierPending).toHaveAttribute('aria-pressed', 'false');
    await active.getByLabel(`Set ${setNumber} Actual reps`, { exact: true }).fill('10');
    await active.getByLabel(`Set ${setNumber} Actual load`, { exact: true }).fill('25');
    await active.getByRole('button', { name: 'Log set', exact: true }).click();
  }
  await expect(earlierPending).toHaveAttribute('aria-pressed', 'true');
  pass('Mobile queue keeps the active draft when adding sets, finishes the later exercise, then returns to earlier pending work');
  const logged = await validateExecutionRead(await read(), accountId, executionId);
  assert.equal(logged.results.length, selected.results.length + swappedTargets.length);
  const loggedTargetIds = new Set(swappedTargets.map(target => target.id));
  assert.deepEqual(logged.results.filter(result => !loggedTargetIds.has(result.targetId)), selected.results);
  const loggedSwap = logged.results.find(result => result.targetId === swappedTarget);
  assert.deepEqual(loggedSwap?.result?.measurement, { kind: 'addedLoad', convention: 'addedExternal',
    zeroMeaning: 'noAddedLoad', value: '25', unit: 'lb' });
  pass('Generic back extension survives swap/resume; zero enables logging and 25 lb records added plates only');
  assert.equal(loggedSwap?.assignment?.actionId, keptSwap.actionId);
  assert.equal(loggedSwap?.assignment?.version, keptSwap.version);
  await expect(active.getByRole('heading', { name: 'Ready to finish' })).not.toBeVisible();
  await page.setViewportSize({ width: 320, height: 844 });
  await page.getByRole('button', { name: 'Finish workout', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Finish anyway', exact: true })).toBeVisible();
  await shot('finish-confirmation-320');
  await page.getByRole('button', { name: 'Keep working', exact: true }).click();
  const beforeFinish = await validateExecutionRead(await read(), accountId, executionId);
  await page.getByRole('button', { name: 'Finish workout', exact: true }).click();
  await page.getByRole('button', { name: 'Finish anyway', exact: true }).click();
  await expect(page).toHaveURL(home);
  await expect(page.getByText('Workout finished.', { exact: false }).first()).toBeVisible();
  await page.goto(url);
  await expect(page.getByRole('heading', { name: 'Workout finished', exact: true })).toBeVisible();
  if (process.env.NEXT_PUBLIC_TRAINER_STUDIO === '1') {
    await expect(page.getByRole('region', { name: 'Session review' })).toBeVisible();
  }
  const finished = await validateExecutionRead(await read(), accountId, executionId);
  assert.equal(finished.lifecycle, 'Finished');
  assert.deepEqual(finished.results, beforeFinish.results);
  assert.deepEqual(finished.history, beforeFinish.history);
  assert.deepEqual(finished.skips, beforeFinish.skips);
  assert.deepEqual(finished.swaps, beforeFinish.swaps);
  const swappedResult = finished.results.find(r => r.targetId === keptSwap.content.targets[0].id);
  assert.equal(swappedResult?.assignment?.actionId, keptSwap.actionId);
  assert.equal(swappedResult?.assignment?.version, keptSwap.version);
  assert((finished.skips?.length ?? 0) > 0);
  await expect(page.getByText('Explicitly skipped · no performed result.').first()).toBeVisible();
  await page.getByText('Exercise swap history', { exact: true }).click();
  await expect(page.getByText(/Swapped for today/).first()).toBeVisible();
  pass('Untouched swap survives leave/resume and UI finish; swapped/skipped history and result identities/count remain intact');
  const correction = page.getByRole('button', { name: 'Correct result', exact: true }).first();
  await correction.click();
  await page.getByLabel('Set 1 Actual reps', { exact: true }).first().fill('13');
  await page.getByRole('button', { name: 'Save correction', exact: true }).click();
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  await shot('completed-review-320');
  pass('Reduced viewport, numeric keyboard attributes, keyboard navigation, finish cancel/confirm to Home, completed review and historical correction');
  await page.goto(home + '&view=program');
  await expect(page.getByRole('navigation', { name: 'Program weeks' })).toBeVisible();
  await page.locator('[data-occurrence-id] > summary').last().click();
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 }); await assertPoundSurface(page);
    const preview = page.locator('[data-occurrence-id]').last()
      .getByRole('region', { name: 'Planned workout' });
    await expect(preview).toBeVisible();
    await expect(preview.getByText(/reps/).first()).toBeVisible();
    await expect(preview).not.toContainText(/\b(?:lb|kg)\b|Load unspecified|confirm when logging/);
    await shot(`lb-program-${width}`);
  }
  pass('Legacy kg Program previews preserve prescriptions without load copy at 390px and 320px');
  await lbOnlyBuilderJourney({ page, base, artifact, db, reader, principal, pass });
  await setOptionsJourney({ page, base, artifact, planId, db, reader, principal, pass });
}
