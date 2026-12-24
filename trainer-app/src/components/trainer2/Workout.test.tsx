import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { randomUUID, webcrypto } from 'node:crypto';
import { mergeExecutionRead, Workout, WorkoutPrescription } from './Workout';
import { ExerciseSwapHistory } from './ExerciseSwapHistory';
import { AddSet } from './AddSet';
import { pilotLogger, studioEnabled, v6Logger, v6Shell } from './studio';
import { currentAssignment, replacementContent } from '@/lib/engine/trainer2/exercise-swap';
import { catalog } from '@/lib/engine/trainer2/catalog';
import { createHypertrophyPlan } from '@/lib/engine/trainer2/plan-builder';

// jsdom has no Web Locks. The persistent browser journey exercises real contention.
Object.defineProperty(navigator, 'locks', { configurable: true, value: {
  request: (_key: string, _options: unknown, callback: () => Promise<void>) => callback(),
} });
const accountId = 'synthetic-workout-account';
const planId = randomUUID(), revisionId = randomUUID();
const occurrence = createHypertrophyPlan().occurrences[0];
const next = { acceptedSequence: '2', occurrences: [{ occurrenceId: occurrence.id, name: occurrence.name, stageName: 'Week 1', status: 'Pending', skip: null }], accountId, planId, revisionId, instructionEpoch: 0, lifecycle: 'Active' as const, occurrence, execution: null };
const response = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });
beforeEach(() => { vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true }))); vi.stubGlobal('scrollBy', vi.fn()); localStorage.clear(); sessionStorage.clear(); vi.stubGlobal('crypto', webcrypto); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
describe('Add set recovery', () => {
  it('retains an uncertain exact addition across reload and recovers after closure', async () => {
    const x = activeFixture(), positionId = x.initial.positions[0].id;
    const refresh = vi.fn(), onAdded = vi.fn();
    const fetch = vi.fn().mockResolvedValue(response({ malformed: true })); vi.stubGlobal('fetch',fetch);
    const view = render(<AddSet execution={x} positionId={positionId} ownershipEpoch={0} locked={false} refresh={refresh} onAdded={onAdded} />);
    await waitFor(() => expect(screen.getByRole('button',{name:'+ Add set'})).toBeEnabled());
    fireEvent.click(screen.getByRole('button',{name:'+ Add set'}));
    await waitFor(() => expect(screen.getByRole('button',{name:'Check addition again'})).toBeEnabled());
    const body = fetch.mock.calls[0][1].body, command = JSON.parse(body), targetId = randomUUID();
    view.unmount();
    fetch.mockResolvedValue(response({replayed:true,outcomeCursor:'1',outcome:{status:'Accepted',actionId:command.actionId,commandType:'AddSet',acceptedSequence:'1',result:{executionId:x.executionId,positionId,targetId,ordinal:3,contentHash:'b'.repeat(64)}}}));
    const closed = {...x,lifecycle:'Finished' as const,additions:[{actionId:command.actionId,contentHash:'b'.repeat(64),content:{target:{id:targetId},ordinal:3}}]} as ExecutionRead;
    refresh.mockResolvedValue(closed);
    render(<AddSet execution={closed} positionId={positionId} ownershipEpoch={0} locked refresh={refresh} onAdded={onAdded} />);
    fireEvent.click(await screen.findByRole('button',{name:'Check addition again'}));
    await waitFor(() => expect(screen.queryByRole('button',{name:'Check addition again'})).toBeNull());
    expect(fetch.mock.calls[1][1].body).toBe(body);expect(onAdded).not.toHaveBeenCalled();
    expect(localStorage.getItem(`trainer2-add-set:${accountId}:${x.executionId}:${positionId}`)).toBeNull();
  });
  it('does not announce or select an addition until authoritative readback confirms it', async () => {
    const x=activeFixture(),positionId=x.initial.positions[0].id,onAdded=vi.fn();
    const fetch=vi.fn().mockImplementation((_url,init)=>{const c=JSON.parse(init.body);return Promise.resolve(response({replayed:false,outcomeCursor:'1',outcome:{status:'Accepted',actionId:c.actionId,commandType:'AddSet',acceptedSequence:'1',result:{executionId:x.executionId,positionId,targetId:randomUUID(),ordinal:3,contentHash:'b'.repeat(64)}}}));});
    vi.stubGlobal('fetch',fetch);
    render(<AddSet execution={x} positionId={positionId} ownershipEpoch={0} locked={false} refresh={async()=>x} onAdded={onAdded} />);
    await waitFor(()=>expect(screen.getByRole('button',{name:'+ Add set'})).toBeEnabled());fireEvent.click(screen.getByRole('button',{name:'+ Add set'}));
    await waitFor(()=>expect(screen.getByRole('button',{name:'Check addition again'})).toBeEnabled());expect(onAdded).not.toHaveBeenCalled();
  });
});
describe('Workout start consumer', () => {
  it.runIf(v6Shell)('keeps a time limit across Train choices without changing the workout started', async () => {
    const document = createHypertrophyPlan();
    const [first, second] = document.occurrences;
    const value = { ...next, occurrence: first, eligibleOccurrenceIds: [first.id, second.id],
      occurrences: document.occurrences.map(o => ({ occurrenceId: o.id, name: o.name, stageName: 'Week', status: 'Pending', skip: null })) };
    const fetch = vi.fn().mockResolvedValueOnce(response(value)).mockResolvedValueOnce(response({ invalid: true }));
    vi.stubGlobal('fetch', fetch);
    const props = { accountId, ownershipEpoch: 0, planId, document };
    const view = render(<Workout {...props} />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Start workout' })).toBeEnabled(), { timeout: 5000 });
    expect(screen.getByText('First set').parentElement).toHaveTextContent(first.positions[0].exercise.name);
    expect(screen.getByText('Choose starting weights')).toBeVisible();
    expect(screen.queryByText('Opening target')).toBeNull();
    expect(screen.getByRole('link', { name: 'View lineup' })).toHaveAttribute('href', '/trainer2/dev/drafts?planId=' + planId + '&view=train');
    view.rerender(<Workout {...props} studioView="train" />);
    fireEvent.change(screen.getByRole('combobox', { name: 'Time available' }), { target: { value: '20' } });
    expect(screen.getAllByText(/min over$|^Fits$/).length).toBeGreaterThan(1);
    fireEvent.click(screen.getByText(/Time & equipment/));
    fireEvent.click(screen.getAllByRole('button', { name: /^Unavailable / })[0]);
    fireEvent.click(screen.getByRole('button', { name: /Select .*workout 2,/ }));
    fireEvent.click(screen.getByText(/Workout details ·/));
    expect(screen.getByRole('region', { name: 'Planned workout' })).toHaveTextContent(second.positions[0].exercise.name);
    fireEvent.click(screen.getByRole('button', { name: 'Expand all' }));
    expect(screen.getByRole('button', { name: 'Collapse all' })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('combobox', { name: 'Time available' })).toHaveValue('20');
    fireEvent.click(screen.getByText(/Time & equipment/));
    expect(screen.getByRole('slider', { name: /Time available/ })).toHaveValue('20');
    const out = screen.getAllByRole('button', { name: /^Unavailable / })[0];
    expect(out).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(out);
    expect(screen.getByText(/Start opens the full workout/)).toBeVisible();
    expect(fetch).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Start workout' }));
    await screen.findByRole('button', { name: 'Check again' });
    expect(JSON.parse(fetch.mock.calls[1][1].body).target).toEqual({ planId, occurrenceId: second.id });
  });

  it('shows the captured warm-up before the active exercise without recording it', () => {
    const execution = activeFixture();
    execution.initial.occurrence.warmup = 'Supported Cossack squats';
    const before = JSON.stringify(execution);
    const refresh = vi.fn();
    render(<ActiveWorkout execution={execution} ownershipEpoch={0} locked={false}
      inputStates={{}} onInputState={vi.fn()} refresh={refresh}
      refreshExecution={async () => execution} />);
    if (v6Logger) fireEvent.click(screen.getByText('Warm-up', { selector: 'summary' }));
    const warmup = screen.getByRole('region', { name: 'Warm-up' });
    expect(warmup).toHaveTextContent('Supported Cossack squats');
    expect(warmup.compareDocumentPosition(screen.getByRole('region', { name: 'Active set' }))
      & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(warmup.querySelector('input,button')).toBeNull();
    expect(refresh).not.toHaveBeenCalled();
    expect(JSON.stringify(execution)).toBe(before);
  });
  it('keeps the home layout through a delayed workout read without exposing start controls', async () => {
    const document = createHypertrophyPlan();
    let resolveRead!: (value: Response) => void;
    vi.stubGlobal('fetch', vi.fn(() => new Promise(resolve => { resolveRead = resolve; })));
    render(<Workout accountId={accountId} ownershipEpoch={0} planId={planId}
      document={document} />);
    expect(screen.getByRole('heading', { name: v6Shell ? 'Today' : 'Training' })).toBeVisible();
    expect(screen.getByRole('status')).toHaveTextContent('Getting your training ready');
    if (v6Shell) expect(screen.getByText('Session plan').closest('[aria-hidden]')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.queryByRole('button', { name: 'Start workout' })).toBeNull();
    expect(screen.queryByRole('progressbar')).toBeNull();
    await act(async () => resolveRead(response({ ...next, occurrence: document.occurrences[0],
      occurrences: document.occurrences.map(o => ({ occurrenceId: o.id, name: o.name,
        stageName: 'Week 1', status: 'Pending', skip: null })) })));
    await screen.findByRole('region', { name: 'Week progress' });
    expect(screen.queryByText('Getting your training ready…')).toBeNull();
  });
  it('keeps failed initial workout reads in the home layout and retries only the read', async () => {
    const fetcher = vi.fn().mockResolvedValue(response({}, 500));
    vi.stubGlobal('fetch', fetcher);
    render(<Workout accountId={accountId} ownershipEpoch={0} planId={planId}
      document={createHypertrophyPlan()} />);
    await screen.findByRole('alert');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
    expect(fetcher.mock.calls.every(call => !call[1]?.method)).toBe(true);
    expect(screen.queryByRole('button', { name: 'Start workout' })).toBeNull();
  });
  it.each(['foreign', 'duplicate', 'missing recommendation'])('fails closed on %s eligibility in the read response', async variant => {
    const eligibleOccurrenceIds = variant === 'foreign' ? [occurrence.id, randomUUID()] : variant === 'duplicate' ? [occurrence.id, occurrence.id] : [];
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response({ ...next, eligibleOccurrenceIds })));
    render(<Workout accountId={accountId} ownershipEpoch={0} planId={planId} />);
    await screen.findByRole('button', { name: 'Reload workout' });
    expect(screen.queryByRole('button', { name: 'Start workout' })).not.toBeInTheDocument();
  });
  it('selects a later same-name workout without writing and starts its exact UUID', async () => {
    const document = createHypertrophyPlan(); document.occurrences[1].name = document.occurrences[0].name;
    const value = { ...next, occurrence: document.occurrences[0], eligibleOccurrenceIds: document.occurrences.slice(0, 4).map(o => o.id),
      occurrences: document.occurrences.map(o => ({ occurrenceId: o.id, name: o.name, stageName: 'Week', status: 'Pending', skip: null })) };
    const fetch = vi.fn().mockResolvedValueOnce(response(value)).mockResolvedValueOnce(response({ invalid: true })); vi.stubGlobal('fetch', fetch);
    const { container } = render(<Workout accountId={accountId} ownershipEpoch={0} planId={planId} document={document} />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Start workout' })).toBeEnabled(), { timeout: 5000 });
    const card = container.querySelector(`[data-occurrence-id="${document.occurrences[1].id}"]`)!;
    fireEvent.click(within(card as HTMLElement).getByRole('button'));
    expect(within(card as HTMLElement).getByRole('button')).toHaveAttribute('aria-pressed', 'true'); expect(fetch).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Start workout' }));
    await screen.findByRole('button', { name: 'Check again' });
    expect(JSON.parse(fetch.mock.calls[1][1].body).target).toEqual({ planId, occurrenceId: document.occurrences[1].id });
  });
  it('only reads on mount and previews without starting', async () => {
    const fetch = vi.fn().mockResolvedValue(response(next)); vi.stubGlobal('fetch', fetch);
    render(<Workout accountId={accountId} ownershipEpoch={0} planId={planId} />);
    await screen.findByRole('button', { name: 'Start workout' }); expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0][1]).toEqual({ cache: 'no-store' });
  });
  it('rejects a malformed next response instead of reporting a false endpoint', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response({ ...next, occurrence: null })));
    render(<Workout accountId={accountId} ownershipEpoch={0} planId={planId} />);
    await screen.findByRole('button', { name: 'Reload workout' });
    expect(screen.queryByText('Plan complete')).not.toBeInTheDocument();
  });
  it('retains the exact uncertain command across remount and blocks repeated clicks', async () => {
    let finish!: (v: Response) => void;
    const fetch = vi.fn().mockResolvedValueOnce(response(next)).mockImplementationOnce(() => new Promise<Response>(resolve => { finish = resolve; })); vi.stubGlobal('fetch', fetch);
    const first = render(<Workout accountId={accountId} ownershipEpoch={0} planId={planId} />);
    const startButton = await screen.findByRole('button', { name: 'Start workout' }); await waitFor(() => expect(startButton).toBeEnabled()); fireEvent.click(startButton);
    const check = await screen.findByRole('button', { name: 'Check again' }); fireEvent.click(check); expect(fetch).toHaveBeenCalledTimes(2);
    const command = fetch.mock.calls[1][1].body;
    finish(response({ invalid: 'response' })); await waitFor(() => expect(check).not.toBeDisabled());
    expect(localStorage.getItem(`trainer2-start:${accountId}:${planId}`)).toBe(command);
    first.unmount(); fetch.mockResolvedValueOnce(response(next)).mockResolvedValueOnce(response({ error: 'temporary' }, 503));
    render(<Workout accountId={accountId} ownershipEpoch={0} planId={planId} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Check again' }));
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(4)); expect(fetch.mock.calls[2][1]).toEqual({ cache: 'no-store' }); expect(fetch.mock.calls[3][1].body).toBe(command);
    expect(screen.queryByText('Workout in progress')).not.toBeInTheDocument();
  });
  it('ignores delayed response after switching plans', async () => {
    let finish!: (v: Response) => void;
    const fetch = vi.fn().mockResolvedValueOnce(response(next)).mockImplementationOnce(() => new Promise<Response>(resolve => { finish = resolve; })); vi.stubGlobal('fetch', fetch);
    const view = render(<Workout key={planId} accountId={accountId} ownershipEpoch={0} planId={planId} />);
    const startButton = await screen.findByRole('button', { name: 'Start workout' }); await waitFor(() => expect(startButton).toBeEnabled()); fireEvent.click(startButton);
    const other = randomUUID(); fetch.mockResolvedValueOnce(response({ ...next, planId: other, occurrence: { ...occurrence, name: 'Other workout' } }));
    view.rerender(<Workout key={other} accountId={accountId} ownershipEpoch={0} planId={other} />);
    await screen.findByRole('heading', { name: 'Other workout' });
    finish(response({ outcome: { status: 'Accepted' } })); await waitFor(() => expect(screen.queryByText(/could not be confirmed/)).not.toBeInTheDocument());
    expect(localStorage.getItem(`trainer2-start:${accountId}:${planId}`)).not.toBeNull();
  });
  it('renders valid zero, optional per-side work and unspecified values distinctly', () => {
    const workout = structuredClone(occurrence); workout.positions = [workout.positions[0]];
    workout.positions[0].targets = [{ ...workout.positions[0].targets[0], required: false, classification: 'optionalFinisher',
      reps: { min: 5, max: 8, basis: 'perSide' }, measurement: { kind: 'addedLoad', value: '0.00', unit: 'lb', convention: 'addedExternal', zeroMeaning: 'noAddedLoad' }, rir: '0', restSeconds: null }];
    render(<WorkoutPrescription workout={workout} />);
    expect(screen.getByText(/0 lb added/)).toBeInTheDocument(); expect(screen.getByText(/per side/)).toBeInTheDocument(); expect(screen.getByText(/Optional/)).toBeInTheDocument(); expect(screen.queryByText(/Rest unspecified/)).not.toBeInTheDocument();
  });
});
import { TrainingOverview, PlannedWorkout } from './TrainingOverview';
import { effortSummary, targetGroups } from './training-summary';

it('shows program position and mixed effort without treating skipped work as performed', () => {
  const document = createHypertrophyPlan();
  const selected = document.occurrences[4];
  selected.positions[0].targets[0].rir = '0';
  const read = { ...next, occurrence: selected, occurrences: document.occurrences.map((o, i) => ({ occurrenceId: o.id, name: o.name, stageName: document.stages.find(s => s.id === o.stageId)!.name, status: i < 3 ? 'Finished' as const : i === 3 ? 'Skipped' as const : 'Pending' as const, skip: null })) };
  render(<TrainingOverview document={document} next={read} />);
  expect(screen.getByRole('heading', { name: 'Week 2 of 5' })).toBeVisible();
  expect(screen.getByText(/Target 0–3 RIR/)).toBeVisible();
  expect(screen.getByRole('progressbar', { name: 'Resolved workout progress' })).toHaveAttribute('aria-valuenow', '0');
  expect(screen.getAllByRole('article')).toHaveLength(4);
  expect(screen.getByRole('link', { name: 'View Program' })).toHaveAttribute('href', expect.stringContaining('view=program'));
});
it('does not collapse unlike targets, units, roles, zero or per-side counts', () => {
  const target = occurrence.positions[0].targets[0];
  const copy = { ...target, id: randomUUID() };
  expect(targetGroups([target, copy])).toHaveLength(1);
  for (const changed of [{ ...copy, rir: '0' }, { ...copy, required: false }, { ...copy, classification: 'rampUp' as const }, { ...copy, restSeconds: '0' }, { ...copy, reps: { ...copy.reps, basis: 'perSide' as const } }, { ...copy, measurement: { kind: 'externalLoad' as const, value: '0', unit: 'lb' as const, convention: 'barbellTotal' as const, zeroMeaning: 'validZero' as const } }]) expect(targetGroups([target, changed])).toHaveLength(2);
  expect(effortSummary({ ...occurrence, positions: [{ ...occurrence.positions[0], targets: [{ ...target, rir: null }] }] })).toBe('Effort not prescribed');
});
it('supports independent workouts and truthful final completion with skipped work', () => {
  const document = createHypertrophyPlan(); delete document.builder; document.occurrences.forEach(o => { delete o.workoutKey; delete o.weekOverride; delete o.overrides; o.positions.forEach(p => { delete p.sourceKey; }); });
  document.stages = document.stages.slice(0, 2); document.occurrences = [document.occurrences[0], document.occurrences[4]];
  const read = { ...next, lifecycle: 'Completed' as const, occurrence: null, occurrences: document.occurrences.map((o, i) => ({ occurrenceId: o.id, name: 'Same name', stageName: 'Same stage', status: i ? 'Skipped' as const : 'Finished' as const, skip: null })) };
  render(<TrainingOverview document={document} next={read} program />);
  expect(screen.getByText(/Saved.*Completed.*read-only/)).toBeVisible();
  expect(screen.getByRole('heading', { name: 'Week 2 workouts' })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: /^Week 1/ }));
  fireEvent.click(screen.getByText(document.occurrences[0].name, { selector: 'summary' }));
  expect(screen.getByText('Finished')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: /^Week 2/ }));
  fireEvent.click(screen.getByText(document.occurrences[1].name, { selector: 'summary' }));
  expect(screen.getByText('Skipped')).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Start workout' })).toBeNull();
});

import { useCallback, useState } from 'react';
import { ActiveWorkout } from './ActiveWorkout';
import type { ExecutionRead } from '@/lib/trainer2-contracts/execution';
import type { SavedSetResult } from '@/lib/trainer2-contracts/set-results';
function activeFixture(source = occurrence) {
  const workout = structuredClone(source);
  workout.positions = workout.positions.slice(0, 2);
  workout.positions.forEach(p => { p.targets = p.targets.slice(0, 2); });
  workout.positions[1].exercise.name = workout.positions[0].exercise.name;
  workout.positions[1].role = 'Accessory';
  workout.positions[0].targets[1].rir = '0';
  return executionFixture(workout);
}
function executionFixture(workout: typeof occurrence) {
  return { contentHash: 'a'.repeat(64), executionId: randomUUID(), lifecycle: 'Open', results: [], initial: { accountId, occurrence: workout,
    positions: workout.positions.map(p => ({ id: randomUUID(), sourcePositionId: p.id, targets: p.targets.map(t => ({ id: randomUUID(), sourceTargetId: t.id })) })) } } as unknown as ExecutionRead;
}
function swappedFixture() {
  const value = activeFixture(), positionId = value.initial.positions[0].id;
  const entry = catalog.find(e => e.name === 'Front Squat')!;
  value.swaps = [{ executionId: value.executionId, positionId, version: 1, actionId: randomUUID(),
    previousActionId: null, instructionEpoch: 0, contentHash: 'b'.repeat(64),
    content: replacementContent(value, positionId, entry), recordedAt: '2026-09-30T15:00:00.000Z' }];
  return value;
}
function revealSetDetails() {
  if (!v6Logger) return;
  const summary = screen.getByText('History, swap & set details');
  if (!summary.closest('details')?.open) fireEvent.click(summary);
}

describe('Exercise swap presentation', () => {
  it.runIf(v6Logger)('reveals retained swap failures instead of leaving a locked first set unexplained', async () => {
    const value = activeFixture();
    sessionStorage.setItem(`trainer2-swap:${accountId}:${value.executionId}:${value.initial.positions[0].id}`, 'invalid');
    render(<ActiveHarness value={value} read={async () => []} />);
    expect(await screen.findByText(/retained exercise change could not be read/)).toBeVisible();
    expect(screen.getByText('History, swap & set details').closest('details')).toHaveAttribute('open');
    expect(screen.getByRole('button', { name: 'Log set' })).toBeDisabled();
  });

  it.each(['result', 'skip'] as const)('hides Swap after a resolved %s while retaining History', kind => {
    const value = activeFixture(), targetId = value.initial.positions[0].targets[0].id;
    if (kind === 'result') value.history = [{ targetId } as SavedSetResult];
    else value.skips = [{ targetId } as NonNullable<ExecutionRead['skips']>[number]];
    render(<ActiveHarness value={value} read={async () => value.results} />);
    revealSetDetails();
    expect(screen.queryByRole('button', { name: 'Swap', hidden: false })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'History' })).toBeVisible();
  });
  it('shows the original and replacement in the queue without changing START', () => {
    const value = swappedFixture(), original = value.initial.occurrence.positions[0].exercise.name;
    render(<ActiveHarness value={value} read={async () => []} />);
    expect(screen.getByText(`${original} → Front Squat · Swapped for today`)).toBeVisible();
    expect(value.initial.occurrence.positions[0].exercise.name).toBe(original);
    revealSetDetails();
    const swap = screen.getByRole('button', { name: 'Swap' }), history = screen.getByRole('button', { name: 'History' });
    for (const button of [swap, history]) expect(button).toHaveClass('min-h-11', 'min-w-20', 'px-3', 'text-xs');
  });
  it('retains every swap and restore in review history, ordered by version', () => {
    const value = swappedFixture(), first = value.swaps![0], original = value.initial.occurrence.positions[0].exercise.name;
    const restore = { ...first, version: 2, actionId: randomUUID(), previousActionId: first.actionId,
      content: replacementContent(value, first.positionId, null), recordedAt: '2026-09-30T15:01:00.000Z' };
    value.swaps = [restore, first];
    render(<ExerciseSwapHistory execution={value} />);
    fireEvent.click(screen.getByText('Exercise swap history'));
    expect(screen.getByText(`Originally ${original}`)).toBeInTheDocument();
    const rows = screen.getAllByRole('listitem');
    expect(rows[1]).toHaveTextContent(`${original} → Front Squat · Swapped for today`);
    expect(rows[2]).toHaveTextContent(`Front Squat → ${original} · Returned to original`);
    expect(rows[2]).toHaveTextContent(restore.recordedAt);
  });
  it('labels a restored queue position and omits swap history for untouched workouts', () => {
    const value = swappedFixture(), first = value.swaps![0], original = value.initial.occurrence.positions[0].exercise.name;
    value.swaps!.push({ ...first, version: 2, actionId: randomUUID(), previousActionId: first.actionId,
      content: replacementContent(value, first.positionId, null) });
    const view = render(<ActiveHarness value={value} read={async () => []} />);
    expect(screen.getByText(`Returned to original: ${original}`)).toBeVisible();
    expect(screen.queryByText(/Swapped for today/)).not.toBeInTheDocument();
    view.unmount();
    render(<ExerciseSwapHistory execution={activeFixture()} />);
    expect(screen.queryByText('Exercise swap history')).not.toBeInTheDocument();
  });
});
import type { SetInputState } from './SetResultRow';
function ActiveHarness({ value, read, readExecution }: {
  value: ExecutionRead; read: () => Promise<SavedSetResult[]>; readExecution?: () => Promise<ExecutionRead>;
}) {
  const [execution, setExecution] = useState(value);
  const [inputs, setInputs] = useState<Record<string, SetInputState>>({});
  const input = useCallback((id: string, state: SetInputState) => setInputs(v => v[id] === state ? v : { ...v, [id]: state }), []);
  return <ActiveWorkout refreshExecution={async () => {
    if (!readExecution) return execution;
    const latest = await readExecution(); setExecution(latest); return latest;
  }} execution={execution} ownershipEpoch={0} locked={false} inputStates={inputs} onInputState={input} refresh={async () => { const results = await read(); setExecution(v => ({ ...v, results })); return results; }} />;
}
function activeTransport(results: SavedSetResult[]) {
  return vi.fn().mockImplementation((_url, init) => {
    if (init.method !== 'POST') return Promise.resolve(response({}, 503));
    const c = JSON.parse(init.body);
    const saved = { executionId: c.target.executionId, targetId: c.target.targetId, performedSetId: c.expected.performedSetId ?? randomUUID(), version: c.expected.resultVersion + 1,
      actionId: c.actionId, recordedAt: new Date().toISOString(), reason: c.intent.reason ?? null, result: c.intent.result };
    results.push(saved);
    return response({ replayed: false, outcomeCursor: '1', outcome: { status: 'Accepted', actionId: c.actionId, commandType: c.commandType, acceptedSequence: '1', result: { executionId: saved.executionId, targetId: saved.targetId, performedSetId: saved.performedSetId, version: saved.version } } });
  });
}
function mockDialogs() {
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value: function (this: HTMLDialogElement) { this.setAttribute('open', ''); } });
  Object.defineProperty(HTMLDialogElement.prototype, 'close', { configurable: true, value: function (this: HTMLDialogElement) { this.removeAttribute('open'); } });
}

it.runIf(v6Logger)('keeps first-set help and tools accessible', () => {
  mockDialogs();
  vi.stubGlobal('fetch', activeTransport([]));
  render(<ActiveHarness value={activeFixture()} read={async () => []} />);
  expect(screen.getByText('History, swap & set details').closest('details')).not.toHaveAttribute('open');
  fireEvent.click(screen.getByRole('button', { name: 'Set help' }));
  expect(screen.getByRole('dialog', { name: 'Logging a set' })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Close' }));
  revealSetDetails();
  expect(screen.getByRole('button', { name: 'Note' })).toBeVisible();
});

it.runIf(v6Logger)('recovers a lost receipt after switching sets and reopening the browser', async () => {
  mockDialogs();
  const value = activeFixture(), results: SavedSetResult[] = [];
  const transport = activeTransport(results);
  const requests: string[] = [];
  let receipt: Response;
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (init.method !== 'POST') return response({}, 503);
    requests.push(String(init.body));
    if (requests.length === 1) {
      receipt = await transport(url, init);
      return response({ malformed: true });
    }
    return response({ ...await receipt.json(), replayed: true });
  });
  const read = vi.fn(async () => [...results]);
  const view = render(<ActiveHarness value={value} read={read} />);
  fireEvent.change(screen.getByLabelText('Set 1 Actual reps'), { target: { value: '7' } });
  fireEvent.click(within(screen.getByLabelText('Set 1 actual result')).getByRole('button', { name: 'Log set' }));
  await screen.findByText('Retry save', { selector: 'button' });
  fireEvent.click(screen.getAllByLabelText(/ set 2, open$/)[0]);
  expect(screen.getByText(/Review unconfirmed save/, { selector: 'button' })).toBeVisible();
  expect(screen.getByRole('region', { name: 'Before finishing' })).toHaveTextContent('Set 1 · Save unconfirmed');
  const timerKey = 'trainer2-rest:' + accountId + ':' + value.executionId;
  const deadline = JSON.parse(localStorage.getItem(timerKey)!).deadline;
  view.unmount();
  sessionStorage.clear();
  render(<ActiveHarness value={value} read={read} />);
  fireEvent.click(await screen.findByText(/Review unconfirmed save/, { selector: 'button' }));
  expect(screen.getByLabelText('Set 1 Actual reps')).toHaveValue('7');
  expect(screen.getByLabelText('Set 1 Actual reps')).toBeDisabled();
  expect(requests).toHaveLength(1);
  fireEvent.click(screen.getByText('Retry save', { selector: 'button' }));
  await screen.findByLabelText('Set 2 Actual reps');
  expect(JSON.parse(localStorage.getItem(timerKey)!).deadline).toBe(deadline);
  expect(requests).toEqual([requests[0], requests[0]]);
  expect(screen.queryByRole('region', { name: 'Before finishing' })).toBeNull();
  expect(results).toHaveLength(1);
  expect(results[0].targetId).toBe(value.initial.positions[0].targets[0].id);
  expect(read).toHaveBeenCalledOnce();
  expect(screen.queryByText('Retry save', { selector: 'button' })).toBeNull();
});

it('compares multiple history sessions without changing unsaved logger inputs', async () => {
  const value = activeFixture(), positionId = value.initial.positions[0].id;
  const firstId = randomUUID(), secondId = randomUUID();
  const result = (load: string | null, reps: number | null, rir: string | null) => ({
    reps: reps === null ? null : { value: reps, basis: 'total' }, rir,
    measurement: load === null ? null : { kind: 'externalLoad', value: load, unit: 'lb', convention: 'machinePlatesPerArm', zeroMeaning: 'validZero' },
  });
  const fetcher = vi.fn().mockResolvedValueOnce(response({ ...(studioEnabled && { assignment: currentAssignment(value, positionId) }), executionId: value.executionId, positionId, limited: false, nextCursor: firstId, sessions: [
    { executionId: firstId, workoutName: 'Deload workout', finishedAt: '2026-10-08T12:00:00.000Z', deload: true, sets: [{ number: 1, result: result('0.000000', 8, '2') }] },
  ] })).mockResolvedValueOnce(response({ ...(studioEnabled && { assignment: currentAssignment(value, positionId) }), executionId: value.executionId, positionId, limited: false, nextCursor: null, sessions: [
    { executionId: secondId, workoutName: 'Earlier workout', finishedAt: '2026-10-01T12:00:00.000Z', deload: null, sets: [{ number: 2, result: result('50.125000', null, null) }] },
  ] }));
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => url.includes('/history?positionId=') ? fetcher(url, init) : Promise.resolve(response({}, 503)));
  mockDialogs();
  render(<ActiveHarness value={value} read={async () => value.results} />);
  fireEvent.change(screen.getByLabelText('Set 1 Actual reps'), { target: { value: '7' } });
  fireEvent.change(screen.getByLabelText('Set 1 Actual load'), { target: { value: '42' } });
  expect(fetcher).toHaveBeenCalledTimes(studioEnabled ? 1 : 0);
  const storageBefore = JSON.stringify(localStorage);
  revealSetDetails();
  fireEvent.click(screen.getByRole('button', { name: 'History' }));
  const dialog = screen.getByRole('dialog', { name: 'Exercise history' });
  expect(await within(dialog).findByText(/Deload workout/, { selector: 'summary' })).toHaveTextContent('Deload');
  expect(within(dialog).getByText('0 lb')).toBeVisible();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Load older workouts' }));
  const earlier = await within(dialog).findByText(/Earlier workout/, { selector: 'summary' });
  fireEvent.click(earlier);
  expect(within(dialog).getByText('50.125 lb')).toBeVisible();
  expect(within(dialog).getByText('0 lb')).toBeVisible();
  expect(within(dialog).getAllByText('plates added per arm')[0]).toBeInTheDocument();
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(fetcher.mock.calls[1][0]).toContain(`cursor=${firstId}`);
  expect(fetcher.mock.calls[0][0]).toContain(`positionId=${positionId}`);
  fireEvent.click(within(dialog).getByRole('button', { name: 'Close history' }));
  expect(screen.getByLabelText('Set 1 Actual reps')).toHaveValue('7');
  expect(screen.getByLabelText('Set 1 Actual load')).toHaveValue('42');
  expect(value.results).toEqual([]);
  expect(JSON.stringify(localStorage)).toBe(storageBefore);
});
it('cancels an older history page on close and ignores it after reopening', async () => {
  const value = activeFixture(), positionId = value.initial.positions[0].id, cursor = randomUUID();
  let finishOlder!: (value: Response) => void;
  const empty = { ...(studioEnabled && { assignment: currentAssignment(value, positionId) }), executionId: value.executionId, positionId, limited: false, nextCursor: null, sessions: [] };
  const fetcher = vi.fn().mockResolvedValueOnce(response({ ...empty, nextCursor: cursor }))
    .mockImplementationOnce(() => new Promise<Response>(resolve => { finishOlder = resolve; }))
    .mockResolvedValueOnce(response(empty));
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => url.includes('/history?positionId=') ? fetcher(url, init) : Promise.resolve(response({}, 503)));
  mockDialogs();
  render(<ActiveHarness value={value} read={async () => []} />);
  revealSetDetails();
  fireEvent.click(screen.getByRole('button', { name: 'History' }));
  const dialog = screen.getByRole('dialog', { name: 'Exercise history' });
  fireEvent.click(await within(dialog).findByRole('button', { name: 'Load older workouts' }));
  const signal = fetcher.mock.calls[1][1].signal as AbortSignal;
  fireEvent.click(within(dialog).getByRole('button', { name: 'Close history' }));
  expect(signal.aborted).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'History' }));
  await within(dialog).findByText('No comparable results found in the workouts checked.');
  await act(async () => { finishOlder(response({ ...empty, nextCursor: cursor })); });
  expect(within(dialog).queryByRole('button', { name: 'Load older workouts' })).not.toBeInTheDocument();
});
// Pilot distinguishes unsaved drafts from untouched sets in the queue.
function unrecordedSet(number: number) {
  return new RegExp(pilotLogger ? ' set ' + number + ', (open|draft)$' : ', set ' + number + ', unrecorded');
}
const recordedFirstSet = pilotLogger ? / set 1, logged$/ : /, set 1, recorded/;

describe('Single active set and queue', () => {
  it.runIf(pilotLogger)('retains Do later across a new tab and finishes the current exercise first', async () => {
    const value = activeFixture(), results: SavedSetResult[] = [];
    const [a, b] = value.initial.positions;
    vi.stubGlobal('fetch', activeTransport(results));
    const mount = () => render(<ActiveHarness value={value} read={async () => [...results]} />);
    const view = mount();
    fireEvent.click(await screen.findByRole('button', { name: 'Do later' }));
    view.unmount();
    sessionStorage.clear();
    mount();
    const jump = screen.getByLabelText('Jump to exercise');
    expect(jump).toHaveValue(b.id);
    expect(screen.getAllByRole('button', { name: unrecordedSet(1) })[0]).toHaveAttribute('aria-pressed', 'true');
    for (const number of [1, 2]) {
      fireEvent.change(screen.getByLabelText('Set ' + number + ' Actual reps'), { target: { value: '8' } });
      fireEvent.click(screen.getByRole('button', { name: 'Log set' }));
      await screen.findByLabelText('Set ' + (number === 1 ? 2 : 1) + ' Actual reps');
    }
    expect(results.map(row => row.targetId)).toEqual(b.targets.map(t => t.id));
    expect(screen.getByLabelText('Jump to exercise')).toHaveValue(a.id);
  });

  it.runIf(studioEnabled).each(['retained', 'missing', 'malformed'])(
    'starts history only for the resolved exercise on resume (%s)', async selection => {
      const value = activeFixture();
      const [first, second] = value.initial.positions;
      const retained = selection === 'retained' ? second.targets[1].id : randomUUID();
      sessionStorage.setItem(`trainer2-active-set:${accountId}:${value.executionId}`,
        selection === 'malformed' ? '{' : JSON.stringify(retained));
      const requests: URL[] = [];
      vi.stubGlobal('fetch', async (url: string) => {
        requests.push(new URL(url, 'https://fixture.test'));
        return response({}, 503);
      });
      render(<ActiveHarness value={value} read={async () => []} />);
      await screen.findByLabelText(selection === 'retained' ? 'Set 2 Actual reps' : 'Set 1 Actual reps');
      expect(requests.map(url => url.searchParams.get('view')).sort()).toEqual(['assigned', 'coach']);
      for (const url of requests) {
        expect(url.searchParams.get('positionId')).toBe(selection === 'retained' ? second.id : first.id);
      }
    });

  it('guards navigation once across multiple drafts, including an inactive draft', () => {
    const value = activeFixture();
    vi.stubGlobal('fetch', activeTransport([]));
    const confirm = vi.fn(() => false);
    vi.stubGlobal('confirm', confirm);
    const listeners = vi.spyOn(window, 'addEventListener');
    const guards = () => listeners.mock.calls.filter(([type]) => type === 'beforeunload');
    try {
      const view = render(<><a href="#leave">Leave</a><ActiveHarness value={value} read={async () => []} /></>);
      expect(guards()).toHaveLength(0);
      fireEvent.change(screen.getByLabelText('Set 1 Actual reps'), { target: { value: '7' } });
      fireEvent.click(screen.getAllByRole('button', { name: unrecordedSet(2) })[0]);
      expect(fireEvent.click(screen.getByText('Leave'))).toBe(false);
      fireEvent.change(screen.getByLabelText('Set 2 Actual reps'), { target: { value: '9' } });
      expect(fireEvent.click(screen.getByText('Leave'))).toBe(false);
      expect(confirm).toHaveBeenCalledTimes(2);
      expect(guards()).toHaveLength(1);
      const unload = () => window.dispatchEvent(new Event('beforeunload', { cancelable: true }));
      expect(unload()).toBe(false);
      view.unmount();
      expect(unload()).toBe(true);
    } finally { listeners.mockRestore(); }
  });
  it.each([false, true])('finishes the current exercise before returning to earlier work (first set explicitly skipped: %s)', async (explicitSkip) => {
    const value = activeFixture(), results: SavedSetResult[] = [];
    if (explicitSkip) value.skips = [{ executionId: value.executionId, targetId: value.initial.positions[0].targets[0].id, actionId: randomUUID(), skippedAt: new Date().toISOString() }];
    const pendingEarlier = explicitSkip ? 2 : 1;
    vi.stubGlobal('fetch', activeTransport(results));
    // Separate command acceptance from the read that confirms the saved set.
    let confirm!: (rows: SavedSetResult[]) => void;
    const firstRead = new Promise<SavedSetResult[]>(resolve => { confirm = resolve; });
    const read = vi.fn(async () => [...results]).mockReturnValueOnce(firstRead);
    render(<ActiveHarness value={value} read={read} />);
    fireEvent.change(screen.getByLabelText(`Set ${pendingEarlier} Actual reps`), { target: { value: '7' } });
    fireEvent.click(screen.getAllByRole('button', { name: unrecordedSet(1) }).at(-1)!);
    fireEvent.change(screen.getByLabelText('Set 1 Actual reps'), { target: { value: '9' } });
    fireEvent.click(screen.getByRole('button', { name: 'Log set' }));
    await waitFor(() => expect(read).toHaveBeenCalledTimes(1));
    expect(screen.getByLabelText('Set 1 Actual reps')).toHaveValue('9');
    await act(async () => confirm([...results]));
    expect(screen.getAllByRole('button', { name: unrecordedSet(2) }).at(-1))
      .toHaveAttribute('aria-pressed', 'true');
    expect(results.map(result => result.targetId)).toEqual([value.initial.positions[1].targets[0].id]);
    fireEvent.change(screen.getByLabelText('Set 2 Actual reps'), { target: { value: '10' } });
    const log = screen.getByRole('button', { name: 'Log set' });
    await waitFor(() => expect(log).toBeEnabled());
    fireEvent.click(log);
    await waitFor(() => expect(screen.getByLabelText(`Set ${pendingEarlier} Actual reps`)).toHaveValue('7'));
    expect(results.map(result => result.targetId)).toEqual(value.initial.positions[1].targets.map(target => target.id));
    expect(screen.getAllByRole('button', { name: new RegExp(pilotLogger ? ` set ${pendingEarlier}, draft$` : `, set ${pendingEarlier}, unrecorded`) })[0]).toHaveAttribute('aria-pressed', 'true');
    if (explicitSkip) expect(screen.getByRole('button', { name: pilotLogger ? / set 1, skipped$/ : /, set 1, skipped/ })).toHaveAttribute('aria-pressed', 'false');
  }, 15000);

  it.each(['in-progress', 'ready', 'saving-last'] as const)('appends a set and preserves existing input (%s)', async (scenario) => {
    const value = activeFixture(), position = value.initial.positions[0];
    const readyToFinish = scenario === 'ready', savingLast = scenario === 'saving-last';
    if (readyToFinish || savingLast) value.skips = value.initial.positions.flatMap(p => p.targets
      .filter(t => !savingLast || t.id !== position.targets[0].id).map(t => ({
      executionId: value.executionId, targetId: t.id, actionId: randomUUID(), skippedAt: new Date().toISOString(),
    })));
    const latest = structuredClone(value), targetId = randomUUID(), hash = 'b'.repeat(64);
    const displayPosition = value.initial.occurrence.positions[0];
    const results: SavedSetResult[] = [], transport = activeTransport(results);
    vi.stubGlobal('fetch', vi.fn().mockImplementation((url, init) => {
      if (!String(url).endsWith('/add-set')) return transport(url, init);
      const command = JSON.parse(init.body);
      latest.additions = [{ executionId: value.executionId, actionId: command.actionId, contentHash: hash,
        recordedAt: new Date().toISOString(), content: {
          policyVersion: 'trainer2-add-set-v1', positionId: position.id, ordinal: 3,
          target: { ...displayPosition.targets[1], id: targetId, required: true, classification: 'working' },
          exercise: displayPosition.exercise, assignment: currentAssignment(value, position.id),
        } }];
      return response({ replayed: false, outcomeCursor: '1', outcome: { status: 'Accepted', commandType: 'AddSet',
        actionId: command.actionId, acceptedSequence: '1',
        result: { executionId: value.executionId, positionId: position.id, targetId, ordinal: 3, contentHash: hash } } });
    }));
    let finishSave!: (results: SavedSetResult[]) => void;
    const read = savingLast ? vi.fn(() => new Promise<SavedSetResult[]>(resolve => { finishSave = resolve; })) : vi.fn(async () => [...results]);
    render(<ActiveHarness value={value} read={read} readExecution={async () => latest} />);
    if (savingLast) {
      fireEvent.change(screen.getByLabelText('Set 1 Actual reps'), { target: { value: '7' } });
      const log = screen.getByRole('button', { name: 'Log set' });
      await waitFor(() => expect(log).toBeEnabled());
      fireEvent.click(log);
      await waitFor(() => expect(read).toHaveBeenCalledOnce());
    } else if (readyToFinish) {
      expect(screen.getByRole('heading', { name: 'Ready to finish' })).toBeVisible();
      if (!pilotLogger) fireEvent.click(screen.getAllByRole('button', { name: 'Show sets' })[0]);
    } else {
      fireEvent.change(screen.getByLabelText('Set 1 Actual reps'), { target: { value: '7' } });
    }
    const add = screen.getAllByRole('button', { name: pilotLogger ? /^Add set to / : '+ Add set' })[0];
    await waitFor(() => expect(add).toBeEnabled());
    fireEvent.click(add);
    if (pilotLogger) fireEvent.click(await screen.findByRole('button', { name: 'Add set' }));
    const added = await screen.findByRole('button', { name: unrecordedSet(3) });
    if (readyToFinish) {
      expect(added).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByLabelText('Set 3 Actual reps')).toBeVisible();
    } else if (savingLast) {
      expect(added).toHaveAttribute('aria-pressed', 'false');
      expect(screen.getByLabelText('Set 1 Actual reps')).toHaveValue('7');
      await act(async () => finishSave([...results]));
      expect(await screen.findByLabelText('Set 3 Actual reps')).toBeVisible();
      expect(added).toHaveAttribute('aria-pressed', 'true');
      expect(results.map(result => result.targetId)).toEqual([position.targets[0].id]);
    } else {
      expect(added).toHaveAttribute('aria-pressed', 'false');
      expect(screen.getByLabelText('Set 1 Actual reps')).toHaveValue('7');
      for (const setNumber of [1, 2]) {
        fireEvent.change(screen.getByLabelText(`Set ${setNumber} Actual reps`), { target: { value: '8' } });
        const log = screen.getByRole('button', { name: 'Log set' });
        await waitFor(() => expect(log).toBeEnabled());
        fireEvent.click(log);
        await screen.findByLabelText(`Set ${setNumber + 1} Actual reps`);
      }
      expect(added).toHaveAttribute('aria-pressed', 'true');
      expect(results.map(result => result.targetId)).toEqual(position.targets.map(target => target.id));
    }
  }, 15000);

  it('renders one editor, preserves drafts by identity, and restores selection on remount', async () => {
    const value = activeFixture(), read = vi.fn().mockResolvedValue([]);
    const view = render(<ActiveHarness value={value} read={read} />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Log set' })).toBeDisabled());
    expect(screen.getAllByLabelText(/Actual reps/)).toHaveLength(1);
    fireEvent.change(screen.getByLabelText('Set 1 Actual reps'), { target: { value: '7' } });
    const chips = screen.getAllByRole('button', { name: unrecordedSet(2) });
    fireEvent.click(chips[0]);
    expect(screen.getByText(studioEnabled ? /^(?:\d|Session target).*0 RIR/ : /Starting target.*0 RIR/)).toBeVisible();
    fireEvent.change(screen.getByLabelText('Set 2 Actual reps'), { target: { value: '0' } });
    fireEvent.click(screen.getAllByRole('button', { name: unrecordedSet(1) })[0]);
    expect(screen.getByLabelText('Set 1 Actual reps')).toHaveValue('7');
    view.unmount();
    render(<ActiveHarness value={value} read={read} />);
    await waitFor(() => expect(screen.getByLabelText('Set 1 Actual reps')).toHaveValue('7'));
    fireEvent.click(screen.getAllByRole('button', { name: unrecordedSet(2) })[0]);
    expect(screen.getByLabelText('Set 2 Actual reps')).toHaveValue('0');
    expect(read).not.toHaveBeenCalled();
  });
  it('advances only after confirmed readback, across duplicate-name exercise identities', async () => {
    const value = activeFixture(), results: SavedSetResult[] = [];
    const fetch = activeTransport(results); vi.stubGlobal('fetch', fetch);
    let confirm!: (v: SavedSetResult[]) => void;
    const read = vi.fn().mockImplementationOnce(() => new Promise<SavedSetResult[]>(r => { confirm = r; })).mockImplementation(() => Promise.resolve([...results]));
    render(<ActiveHarness value={value} read={read} />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Log set' })).toBeDisabled());
    fireEvent.change(screen.getByLabelText('Set 1 Actual reps'), { target: { value: '0' } });
    fireEvent.click(screen.getByRole('button', { name: 'Log set' }));
    await waitFor(() => expect(read).toHaveBeenCalled());
    expect(screen.getByLabelText('Set 1 Actual reps')).toBeInTheDocument();
    confirm([...results]);
    await screen.findByLabelText('Set 2 Actual reps');
    fireEvent.change(screen.getByLabelText('Set 2 Actual reps'), { target: { value: '8' } });
    fireEvent.click(screen.getByRole('button', { name: 'Log set' }));
    if (studioEnabled) {
      await screen.findByLabelText('Set 1 Actual reps');
      expect(screen.getByLabelText('Jump to exercise')).toHaveValue(value.initial.positions[1].id);
    } else await screen.findByText('Accessory · Set 1 of 2');
    expect(results.map(r => r.targetId)).toEqual(value.initial.positions[0].targets.map(t => t.id));
    expect(screen.getByRole('progressbar', { name: 'Resolved set progress' })).toHaveAttribute('aria-valuenow', '2');
  });
  it.each([false, true])('does not pull selection back after a late response (return to original: %s)', async (returnToOriginal) => {
    const value = activeFixture(), results: SavedSetResult[] = [], transport = activeTransport(results);
    let reply!: () => void;
    vi.stubGlobal('fetch', vi.fn().mockImplementation((...args) => args[1].method !== 'POST' ? transport(...args) : new Promise<Response>(resolve => { reply = () => resolve(transport(...args)); })));
    render(<ActiveHarness value={value} read={async () => [...results]} />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Log set' })).toBeDisabled());
    fireEvent.change(screen.getByLabelText('Set 1 Actual reps'), { target: { value: '8' } });
    fireEvent.click(screen.getByRole('button', { name: 'Log set' }));
    fireEvent.click(screen.getAllByRole('button', { name: unrecordedSet(2) })[1]);
    fireEvent.change(screen.getByLabelText('Set 2 Actual reps'), { target: { value: '11' } });
    if (returnToOriginal) fireEvent.click(screen.getAllByRole('button', { name: unrecordedSet(1) })[0]);
    reply();
    await waitFor(() => expect(screen.getByRole('progressbar', { name: 'Resolved set progress' })).toHaveAttribute('aria-valuenow', '1'));
    if (returnToOriginal) expect(screen.getByRole('button', { name: recordedFirstSet })).toHaveAttribute('aria-pressed', 'true');
    else expect(screen.getByLabelText('Set 2 Actual reps')).toHaveValue('11');
    expect(results[0].targetId).toBe(value.initial.positions[0].targets[0].id);
  });
  it('adjusts explicit zero and units without saving, with optional RIR distinct from RPE', async () => {
    const value = activeFixture();
    render(<ActiveHarness value={value} read={async () => []} />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Log set' })).toBeDisabled());
    const step = pilotLogger ? '2.5' : '5';
    fireEvent.click(screen.getByRole('button', { name: 'Increase load by ' + step + ' lb' }));
    expect(screen.getByLabelText('Set 1 Actual load')).toHaveValue(step);
    fireEvent.click(screen.getByRole('button', { name: 'Decrease load by ' + step + ' lb' }));
    expect(screen.getByLabelText('Set 1 Actual load')).toHaveValue('0');
    if (pilotLogger) {
      const rir = screen.getByLabelText('Set 1 Actual RIR (optional)');
      fireEvent.change(rir, { target: { value: '0' } });
      expect(rir).toHaveValue('0');
      fireEvent.change(rir, { target: { value: '' } });
      expect(rir).toHaveValue('');
      expect(screen.getByRole('progressbar', { name: 'Resolved set progress' })).toHaveAttribute('aria-valuenow', '0');
      return;
    }
    fireEvent.click(screen.getByRole('button', { name: '0 RIR' }));
    expect(screen.getByRole('button', { name: '0 RIR' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: '0 RIR' }));
    expect(screen.getByRole('button', { name: '0 RIR' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('progressbar', { name: 'Resolved set progress' })).toHaveAttribute('aria-valuenow', '0');
  });
});


import { createHash } from 'node:crypto';
import { canonicalJson } from '@/lib/trainer2-contracts/canonical-json';
function openExecution(source = occurrence, fixture = activeFixture(source)) {
  const value = { ...fixture, finish: null }, document = createHypertrophyPlan();
  const digest = (v: unknown) => createHash('sha256').update(canonicalJson(v)).digest('hex');
  const instructions = { version: 1, restrictions: [], exceptions: [] };
  value.initial = { ...value.initial, schemaVersion: 1, kind: 'START', provenance: 'VERIFIED_START', policyVersion: 'trainer2-start-v1',
    executionId: value.executionId, planId, revisionId, sourceContentHash: 'a'.repeat(64), startedAt: new Date().toISOString(),
    stage: { id: value.initial.occurrence.stageId, name: 'Week 1' }, progression: document.progression,
    instructions: { epoch: 0, revisionId: null, contentHash: digest(instructions), document: instructions } } as ExecutionRead['initial'];
  value.contentHash = digest(value.initial);
  return value;
}

it.runIf(v6Shell)('keeps Resume bound to the open execution while previewing a different workout', async () => {
  const document = createHypertrophyPlan();
  const first = document.occurrences[0];
  const execution = openExecution(first);
  const value = { ...next, execution, occurrence: first, eligibleOccurrenceIds: document.occurrences.slice(0, 4).map(o => o.id),
    occurrences: document.occurrences.map(o => ({ occurrenceId: o.id, name: o.name, stageName: 'Week', status: 'Pending', skip: null })) };
  const fetch = vi.fn().mockResolvedValueOnce(response(value));
  vi.stubGlobal('fetch', fetch);
  render(<Workout accountId={accountId} ownershipEpoch={0} planId={planId} document={document} studioView="train" />);
  const href = '/trainer2/dev/executions/' + execution.executionId;
  expect(await screen.findByRole('link', { name: 'Resume workout' })).toHaveAttribute('href', href);
  const other = screen.getByRole('button', { name: /Select .*workout 2,/ });
  await waitFor(() => expect(other).toBeEnabled());
  fireEvent.click(other);
  expect(other).toHaveAttribute('aria-pressed', 'true');
  const panel = within(screen.getByRole('region', { name: 'Workout preview' }));
  expect(panel.getByRole('link', { name: /^Resume / })).toHaveAttribute('href', href);
  expect(panel.queryByRole('button', { name: 'Start workout' })).toBeNull();
  expect(fetch).toHaveBeenCalledTimes(1);
});

import { unrecordedTargets } from '@/lib/trainer2-contracts/workout-finish';
import { Profiler, type ReactNode } from 'react';

it.runIf(v6Logger && process.env.TRAINER_BASELINE === '1')('measures the synthetic workout journey', async () => {
  mockDialogs();
  const plan = createHypertrophyPlan();
  const first = plan.occurrences[0];
  const value = openExecution(first, executionFixture(first));
  const { executionId } = value;
  const previous = { executionId: randomUUID(), workoutName: 'Previous Lower A', deload: false,
    finishedAt: '2026-10-01T12:00:00.000Z', sets: [{ number: 1, result: {
      measurement: null, reps: { value: 12, basis: 'total' }, rir: '2',
    } }] };
  const path = '/api/trainer2/executions/' + executionId;
  const results: SavedSetResult[] = [];
  const record = activeTransport(results);
  let started = false;
  let saved: ExecutionRead = value;
  const requests: { route: string; body: Response; signal?: AbortSignal | null }[] = [];
  const assign = vi.fn();
  vi.stubGlobal('location', { ...window.location, assign });

  function serve(url: string, init: RequestInit) {
    if (url === '/api/trainer2/plans/' + planId + '/next') {
      return response({ ...next, occurrence: first, execution: started ? saved : null,
        occurrences: plan.occurrences.map(o => ({ occurrenceId: o.id, name: o.name,
          stageName: 'Week 1', status: 'Pending', skip: null })) });
    }
    if (url === path || url === path + '?view=results') return response(saved);
    if (url.startsWith(path + '/history?')) {
      const params = new URL(url, 'https://fixture.test').searchParams;
      const positionId = params.get('positionId')!;
      if (params.get('view') === 'coach') {
        return response({ executionId, assignment: currentAssignment(saved, positionId), deload: false, exposures: [] });
      }
      return response({ executionId, positionId, assignment: currentAssignment(saved, positionId),
        limited: false, nextCursor: null,
        sessions: positionId === value.initial.positions.at(-1)?.id ? [previous] : [] });
    }
    const command = JSON.parse(String(init.body));
    const { actionId, commandType } = command;
    const accepted = (result: unknown) => response({ replayed: false, outcomeCursor: '3', outcome: {
      status: 'Accepted', actionId, commandType, acceptedSequence: '3', result,
    } });
    if (url === '/api/trainer2/executions/start') {
      started = true;
      return accepted({ executionId, planId, revisionId, occurrenceId: first.id, contentHash: value.contentHash });
    }
    if (url === '/api/trainer2/executions/results') {
      const reply = record(url, init);
      saved = { ...value, results: [...results] };
      return reply;
    }
    if (url === '/api/trainer2/executions/finish') {
      saved = { ...saved, lifecycle: 'Finished', finish: {
        actionId, finishedAt: new Date().toISOString(), expected: command.expected,
        unknownTargetIds: unrecordedTargets(saved).map(t => t.targetId).sort(), planCompleted: false,
      } };
      return accepted({ executionId, planId, occurrenceId: first.id, planCompleted: false });
    }
    throw new Error('Unexpected request ' + url);
  }
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    const reply: Response = serve(url, init);
    const route = url.startsWith(path + '/') ? new URL(url, 'https://fixture.test').searchParams.get('view')!
      : url === path ? 'execution' : url === path + '?view=results' ? 'readback' : url.split('/').pop()!;
    requests.push({ route, body: reply.clone(), signal: init.signal });
    return reply;
  });

  let commits = 0;
  const mount = (child: ReactNode) => render(<Profiler id="Workout" onRender={() => commits++}>{child}</Profiler>);
  const measurements: { step: string; ms: number; commits: number; requests: number; aborted: number; bytes: number }[] = [];
  async function measure(step: string, expected: string[], run: () => Promise<void>) {
    const before = commits;
    const start = performance.now();
    await run();
    const ms = Math.round(performance.now() - start);
    const calls = requests.splice(0);
    // Allow removal of the superseded history pair on resume.
    const routes = calls.map(c => c.route);
    if (step === 'Resume' && routes.length > expected.length) {
      expect(routes, step).toEqual([...expected, 'coach', 'assigned']);
      expect(calls.slice(2, 4).every(c => c.signal?.aborted)).toBe(true);
    } else {
      expect(routes, step).toEqual(expected);
    }
    const sizes = await Promise.all(calls.map(async c => (await c.body.arrayBuffer()).byteLength));
    measurements.push({ step, ms, commits: commits - before, requests: calls.length,
      aborted: calls.filter(c => c.signal?.aborted).length, bytes: sizes.reduce((sum, n) => sum + n, 0) });
  }
  const home = <Workout accountId={accountId} ownershipEpoch={0} planId={planId} document={plan} />;
  const logger = <Workout accountId={accountId} ownershipEpoch={0} executionId={executionId} />;
  const button = (name: string) => screen.getByRole('button', { name });
  await measure('Today', ['next'], async () => {
    mount(home);
    await waitFor(() => expect(button('Start workout')).toBeEnabled());
  });
  await measure('Start', ['start', 'execution', 'coach', 'assigned'], async () => {
    fireEvent.click(button('Start workout'));
    await waitFor(() => expect(assign).toHaveBeenCalledWith('/trainer2/dev/executions/' + executionId));
    cleanup();
    mount(logger);
    await screen.findByLabelText('Set 1 Actual reps');
    await screen.findByRole('button', { name: /^No match/ });
  });
  await measure('Log', ['results', 'readback'], async () => {
    fireEvent.change(screen.getByLabelText('Set 1 Actual reps'), { target: { value: '8' } });
    fireEvent.click(button('Log set'));
    await screen.findByLabelText('Set 2 Actual reps');
    expect(results).toHaveLength(1);
    expect(results[0].result?.reps?.value).toBe(8);
  });
  await measure('Switch', ['coach', 'assigned'], async () => {
    fireEvent.click(screen.getAllByRole('button', { name: unrecordedSet(1) }).at(-1)!);
    await screen.findByLabelText('Set 1 Actual reps');
    await screen.findByText(/Results for Previous Lower A/);
  });
  await measure('History', [], async () => {
    fireEvent.click(button('History'));
    const history = within(await screen.findByRole('dialog', { name: 'Exercise history' }));
    expect(history.getByText('12')).toBeVisible();
    fireEvent.click(history.getByText('Close history'));
  });
  cleanup();
  await measure('Resume', ['next', 'execution', 'coach', 'assigned'], async () => {
    mount(home);
    expect(await screen.findByRole('link', { name: 'Resume workout' }))
      .toHaveAttribute('href', '/trainer2/dev/executions/' + executionId);
    cleanup();
    mount(logger);
    await screen.findByLabelText('Set 1 Actual reps');
    expect(screen.getAllByRole('button', { name: unrecordedSet(1) }).at(-1)).toHaveAttribute('aria-pressed', 'true');
    await screen.findByText(/Results for Previous Lower A/);
  });
  await measure('Finish', ['finish', 'execution'], async () => {
    fireEvent.click(button('Review workout'));
    fireEvent.click(await screen.findByText('Finish anyway'));
    await screen.findByLabelText('Session review');
  });
  console.table(measurements);
}, 30000);

it.runIf(v6Shell)('shows the recap only after a confirmed finish read and retries the same request', async () => {
  mockDialogs();
  const value = openExecution();
  const requests: string[] = [];
  let saved: unknown = value;
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
    if (url.includes('/history')) return response({}, 404);
    if (!url.endsWith('/finish')) return response(saved);
    requests.push(String(init.body));
    const command = JSON.parse(String(init.body));
    if (requests.length === 2) saved = { ...value, lifecycle: 'Finished', finish: {
      actionId: command.actionId, finishedAt: new Date().toISOString(), expected: command.expected,
      unknownTargetIds: unrecordedTargets(value).map(t => t.targetId).sort(), planCompleted: false,
    } };
    return response({ replayed: requests.length > 1, outcomeCursor: '1', outcome: {
      status: 'Accepted', actionId: command.actionId, commandType: 'FinishExecution', acceptedSequence: '1',
      result: { executionId: value.executionId, planId, occurrenceId: value.initial.occurrence.id, planCompleted: false },
    } });
  }));
  render(<Workout accountId={accountId} ownershipEpoch={0} executionId={value.executionId} />);
  const begin = await screen.findByRole('button', { name: pilotLogger ? 'Review workout' : 'Finish workout' });
  await waitFor(() => expect(begin).toBeEnabled());
  fireEvent.click(begin);
  fireEvent.click(await screen.findByText('Finish anyway'));
  const retry = await screen.findByText('Check finish again');
  expect(screen.queryByLabelText('Session review')).toBeNull();
  fireEvent.click(retry);
  const recap = within(await screen.findByLabelText('Session review'));
  expect(recap.getByText('Back to Today')).toBeVisible();
  expect(recap.getByText('Progress')).toHaveAttribute('href', expect.stringContaining('&view=progress'));
  expect(requests).toEqual([requests[0], requests[0]]);
  expect(sessionStorage.getItem('trainer2-finish:' + accountId + ':' + value.executionId)).toBeNull();
});

it('integrates one active panel with finish controls across input-state updates', async () => {
  const value = openExecution();
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(value)));
  render(<Workout accountId={accountId} ownershipEpoch={0} executionId={value.executionId} />);
  await waitFor(() => expect(screen.getByRole('button', { name: pilotLogger ? 'Review workout' : 'Finish workout' })).toBeEnabled(), { timeout: 5000 });
  fireEvent.change(screen.getByLabelText('Set 1 Actual reps'), { target: { value: '8' } });
  expect(screen.getAllByRole('region', { name: 'Active set' })).toHaveLength(1);
  expect(screen.getAllByLabelText(/Actual reps/)).toHaveLength(1);
  const finish = screen.getByRole('button', { name: pilotLogger ? 'Review workout' : 'Finish workout' });
  expect(finish).toBeDisabled();
  expect(finish).toHaveAccessibleDescription(/Set 1 · Unsaved edits/);
  if (pilotLogger) {
    expect(screen.getByRole('button', { name: 'Finish' })).toHaveAccessibleDescription(/Set 1 · Unsaved edits/);
    fireEvent.click(screen.getByRole('button', { name: 'Discard draft' }));
    await waitFor(() => expect(finish).toBeEnabled());
    expect(finish).not.toHaveAttribute('aria-describedby');
  }
});

it('identifies unreadable input on an inactive set and reviews it without clearing or submitting it', async () => {
  const value = openExecution();
  const target = value.initial.positions[1].targets[1];
  const key = `trainer2-result:${accountId}:${value.executionId}:${target.id}`;
  sessionStorage.setItem(key, '{');
  const fetch = vi.fn(async (url: string, init: RequestInit) =>
    url.includes('/history') || init.method === 'POST' ? response({}, 503) : response(value));
  vi.stubGlobal('fetch', fetch);
  render(<Workout accountId={accountId} ownershipEpoch={0} executionId={value.executionId} />);
  const review = await screen.findByRole('button', { name: /Set 2 · Entry unreadable.*Review set/ });
  const finish = screen.getByRole('button', { name: pilotLogger ? 'Review workout' : 'Finish workout' });
  expect(finish).toBeDisabled();
  expect(finish).toHaveAccessibleDescription(/Set 2 · Entry unreadable/);
  expect(screen.getByLabelText('Set 1 Actual reps')).toBeEnabled();
  fireEvent.click(review);
  expect(screen.queryByLabelText('Set 2 Actual reps')).toBeNull();
  expect(screen.getByLabelText('Retained device input')).toHaveValue('{');
  expect(screen.getByText(/retained result request could not be read/)).toBeVisible();
  expect(finish).toBeDisabled();
  expect(localStorage.getItem(key)).toBe('{');
  expect(fetch.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false);
});

it('reviews each draft by target even when exercise titles and set numbers match', () => {
  const value = activeFixture();
  vi.stubGlobal('fetch', activeTransport([]));
  render(<ActiveHarness value={value} read={async () => []} />);
  const reps = () => screen.getByLabelText('Set 1 Actual reps');
  fireEvent.change(reps(), { target: { value: '6' } });
  fireEvent.click(screen.getAllByRole('button', { name: unrecordedSet(1) }).at(-1)!);
  fireEvent.change(reps(), { target: { value: '9' } });
  const actions = within(screen.getByRole('region', { name: 'Before finishing' })).getAllByRole('button');
  expect(actions).toHaveLength(2);
  expect(actions[0]).toHaveAccessibleName(/^Exercise 1 ·/);
  expect(actions[1]).toHaveAccessibleName(/^Exercise 2 ·/);
  fireEvent.click(actions[0]);
  expect(reps()).toHaveValue('6');
  fireEvent.click(actions[1]);
  expect(reps()).toHaveValue('9');
});

import { startLocalRest, restRemaining, readRest } from './rest-state';
it('counts eight seconds of network delay toward rest and ignores replay or older actions', () => {
  const timer = startLocalRest(null, 'first', 1000, 180);
  expect(restRemaining(timer, 9000)).toBe(172);
  expect(restRemaining(timer, 750)).toBe(180);
  expect(restRemaining(timer, 181000)).toBe(0);
  const dismissed = { ...timer, deadline: 1000 };
  expect(startLocalRest(readRest(JSON.stringify(dismissed)), 'first', 9000, 180)).toEqual(dismissed);
  const next = startLocalRest(timer, 'second', 11000, 120);
  expect(startLocalRest(next, 'older', 9000, 180).deadline).toBe(next.deadline);
  expect(readRest('{"version":1}')).toBeNull();
});

import { RestBar } from './RestBar';
import { WorkoutClock, runningClock } from './WorkoutClock';

it('stops ticking while paused and resumes with excluded time removed', () => {
  vi.useFakeTimers();
  try {
    const now = Date.now();
    const props = { started: new Date(now - 10000).toISOString(), onToggle: vi.fn() };
    const view = render(<WorkoutClock {...props} clock={runningClock} />);
    act(() => vi.advanceTimersByTime(1000));
    expect(screen.getByText('0:11')).toBeVisible();
    view.rerender(<WorkoutClock {...props} clock={{ pausedAt: now + 1000, excluded: 0 }} />);
    expect(vi.getTimerCount()).toBe(0);
    act(() => vi.advanceTimersByTime(5000));
    view.rerender(<WorkoutClock {...props} clock={{ pausedAt: null, excluded: 5000 }} />);
    act(() => vi.advanceTimersByTime(1000));
    expect(screen.getByText('0:12')).toBeVisible();
    view.unmount();
    expect(vi.getTimerCount()).toBe(0);
  } finally { vi.useRealTimers(); }
});

it('keeps storage sync while idle and stops ticking at the rest deadline', () => {
  vi.useFakeTimers();
  try {
    const now = Date.now();
    const rest = { version: 1 as const, recordedAt: now, event: 'a', seen: ['a'], duration: 1250, deadline: now + 1250 };
    const props = { storageKey: 'timer-test', onChange: vi.fn() };
    const view = render(<RestBar {...props} state={null} />);
    expect(vi.getTimerCount()).toBe(0);
    window.dispatchEvent(new StorageEvent('storage', { key: props.storageKey, newValue: JSON.stringify(rest) }));
    expect(props.onChange).toHaveBeenCalledWith(rest);
    view.rerender(<RestBar {...props} state={rest} />);
    expect(screen.getByRole('timer')).toHaveTextContent('0:02');
    act(() => vi.advanceTimersByTime(1250));
    expect(screen.queryByRole('timer')).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
    view.rerender(<RestBar {...props} state={{ ...rest, deadline: Date.now() + 1000 }} />);
    expect(screen.getByRole('timer')).toHaveTextContent('0:01');
    view.unmount();
    expect(vi.getTimerCount()).toBe(0);
  } finally { vi.useRealTimers(); }
});
import { MuscleTags } from './MuscleTags';
it('exposes timer adjustments without disclosure and clamps below zero without changing event identity', async () => {
  const now = Date.now();
  const state = { version: 1 as const, deadline: now + 10000, duration: 180000, recordedAt: now, actionId: 'event', seen: ['event'] };
  const change = vi.fn();
  // Use a real record-derived state to retain the persisted rest-state contract.
  const record = { executionId: randomUUID(), targetId: randomUUID(), performedSetId: randomUUID(), actionId: randomUUID(), version: 1, reason: null,
    recordedAt: new Date(now).toISOString(), result: { reps: null, measurement: null, rir: null } };
  const timer = { ...startLocalRest(null, record.actionId, now, 180), deadline: state.deadline };
  const view = render(<RestBar state={timer} storageKey="timer-test" onChange={change} />);
  fireEvent.click(await screen.findByRole('button', { name: '+30 seconds' }));
  expect(screen.getByRole('timer', { name: 'Rest remaining' })).not.toHaveAttribute('aria-live');
  if (v6Logger) {
    view.rerender(<RestBar state={change.mock.calls[0][0]} storageKey="timer-test" onChange={change} />);
    expect(screen.getByRole('status')).toHaveTextContent(/Rest adjusted to \d+ seconds/);
    view.rerender(<RestBar state={timer} storageKey="timer-test" onChange={change} />);
  }
  expect(change.mock.calls[0][0].deadline).toBe(timer.deadline + 30000);
  fireEvent.click(screen.getByRole('button', { name: '−30 seconds' }));
  const adjusted = change.mock.calls[1][0];
  expect(restRemaining(adjusted, Date.now())).toBe(0);
  expect(adjusted.seen).toEqual(timer.seen);
  expect(readRest(localStorage.getItem('timer-test'))).toEqual(adjusted);
  localStorage.removeItem('timer-test');
});
it('resolves V1 muscle metadata by catalog identity and omits custom descriptions', () => {
  const exercise = createHypertrophyPlan().occurrences[0].positions[0].exercise;
  const view = render(<MuscleTags exercise={exercise} />);
  expect(screen.getByLabelText('Primary muscle: Quads')).toBeVisible();
  expect(screen.getByLabelText('Secondary muscle: Hamstrings')).toBeVisible();
  view.rerender(<MuscleTags exercise={{ kind: 'authoredDescription', name: exercise.name, variation: '' }} />);
  expect(view.container).toBeEmptyDOMElement();
});
it('returns from a recorded-set edit without discarding input for either target', async () => {
  const value = activeFixture();
  const recorded: SavedSetResult = { executionId: value.executionId, targetId: value.initial.positions[0].targets[0].id, performedSetId: randomUUID(), actionId: randomUUID(), version: 1, reason: null,
    recordedAt: new Date().toISOString(), result: { reps: { value: 8, basis: 'total' }, measurement: null, rir: '0' } };
  value.results = [recorded];
  render(<ActiveHarness value={value} read={async () => [recorded]} />);
  await waitFor(() => expect(screen.getByRole('button', { name: 'Log set' })).toBeEnabled());
  fireEvent.change(screen.getByLabelText('Set 2 Actual reps'), { target: { value: '11' } });
  fireEvent.click(screen.getByRole('button', { name: recordedFirstSet }));
  expect(screen.getByText(studioEnabled ? /Edit saved set/ : 'EDIT SAVED SET')).toBeVisible();
  fireEvent.change(screen.getByLabelText('Set 1 Actual reps'), { target: { value: '9' } });
  fireEvent.click(screen.getByRole('button', { name: 'Return to active set' }));
  expect(screen.getByLabelText('Set 2 Actual reps')).toHaveValue('11');
  fireEvent.click(screen.getByRole('button', { name: pilotLogger ? / set 1, draft$/ : /, set 1, recorded/ }));
  expect(screen.getByLabelText('Set 1 Actual reps')).toHaveValue('9');
});

it('keeps legacy sparse results compact in the exercise queue', () => {
  const value = activeFixture();
  value.results = [{ executionId: value.executionId, targetId: value.initial.positions[0].targets[0].id, performedSetId: randomUUID(), actionId: randomUUID(), version: 1, reason: null,
    recordedAt: new Date().toISOString(), result: { reps: null, measurement: null, rir: '3' } }];
  render(<ActiveHarness value={value} read={async () => value.results} />);
  expect(screen.getByRole('button', { name: recordedFirstSet })).toHaveTextContent(pilotLogger ? /1.*\u2713/ : /1· 3 RIR/);
  expect(screen.getByRole('button', { name: recordedFirstSet })).not.toHaveTextContent('unspecified');
});

it('offers Finish in the ready card for a mix of logged and explicitly skipped sets', async () => {
  const value = activeFixture();
  const targets = value.initial.positions.flatMap(p => p.targets);
  value.results = targets.slice(0, -1).map(t => ({ executionId: value.executionId, targetId: t.id,
    performedSetId: randomUUID(), version: 1, actionId: randomUUID(), recordedAt: new Date().toISOString(),
    reason: null, result: { reps: { value: 8, basis: 'total' }, measurement: null, rir: '3' } }));
  value.skips = [{ executionId: value.executionId, targetId: targets.at(-1)!.id, actionId: randomUUID(), skippedAt: new Date().toISOString() }];
  render(<ActiveHarness value={value} read={vi.fn()} />);
  const finish = await screen.findByRole('button', { name: 'Finish workout' });
  await waitFor(() => expect(finish).toBeEnabled());
  expect(screen.getByRole('heading', { name: 'Ready to finish' })).toBeVisible();
  expect(finish).toHaveAttribute('form', `trainer2-finish-form-${value.executionId}`);
  expect(screen.queryByText('To log')).toBeNull();
});

it.each([-180, 200])('aligns the active card beneath the sticky timer regardless of its top %i and falls back after dismissal', async (timerTop) => {
  const rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const top = this.getAttribute('aria-label') === 'Rest timer' ? timerTop : -100;
    return { top, bottom: top + 72, height: 72, left: 0, right: 390, width: 390, x: 0, y: top, toJSON: () => ({}) };
  });
  const scroll = vi.spyOn(window, 'scrollBy').mockImplementation(() => {});
  try {
    const value = activeFixture(), results: SavedSetResult[] = [];
    vi.stubGlobal('fetch', activeTransport(results));
    render(<ActiveHarness value={value} read={async () => [...results]} />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Log set' })).toBeDisabled());
    fireEvent.change(screen.getByLabelText('Set 1 Actual reps'), { target: { value: '8' } });
    fireEvent.click(screen.getByRole('button', { name: 'Log set' }));
    await screen.findByLabelText('Set 2 Actual reps');
    expect(screen.getByRole('complementary', { name: 'Rest timer' })).toBeVisible();
    expect(scroll).toHaveBeenLastCalledWith(expect.objectContaining({ top: -192 }));
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss rest timer' }));
    await waitFor(() => expect(screen.queryByRole('complementary', { name: 'Rest timer' })).toBeNull());
    fireEvent.click(screen.getAllByRole('button', { name: unrecordedSet(1) }).at(-1)!);
    expect(scroll).toHaveBeenLastCalledWith(expect.objectContaining({ top: -116 }));
  } finally { rect.mockRestore(); scroll.mockRestore(); }
});

it('older execution reads cannot drop accepted additions or restore an obsolete assignment', () => {
  const old=activeFixture(),current=structuredClone(old);
  current.additions=[{actionId:randomUUID()}] as ExecutionRead['additions'];
  expect(mergeExecutionRead(current,old)).toBe(current);
  const swapped=swappedFixture(),unswapped={...swapped,swaps:[]};
  expect(mergeExecutionRead(swapped,unswapped)).toBe(swapped);
});

it('keeps finished and skipped current-week selection read-only and never offers Start for them', async () => {
  const document = createHypertrophyPlan(), finishedId = randomUUID();
  const rows = document.occurrences.map((o, i) => ({ occurrenceId: o.id, name: o.name, stageName: 'Week', status: i === 0 ? 'Finished' : i === 1 ? 'Skipped' : 'Pending', skip: i === 1 ? {actionId:randomUUID(),actorAccountId:accountId,revisionId,skippedAt:'2026-10-04T12:00:00.000Z',planCompleted:false} : null, ...(i === 0 ? {executionId: finishedId} : {}) }));
  const value = {...next, occurrence: document.occurrences[2], occurrences: rows, eligibleOccurrenceIds: document.occurrences.slice(2,4).map(o=>o.id),
    week: {index:0, firstOccurrenceId:document.occurrences[0].id, occurrenceIds:document.occurrences.slice(0,4).map(o=>o.id),ready:false,final:false}};
  const fetch = vi.fn().mockResolvedValue(response(value)); vi.stubGlobal('fetch',fetch);
  render(<Workout accountId={accountId} ownershipEpoch={0} planId={planId} document={document} />);
  await waitFor(() => expect(screen.getByRole('button', { name: 'Start workout' })).toBeEnabled(), { timeout: 5000 });
  fireEvent.click(screen.getByRole('button',{name:/Select Lower A, workout 1/}));
  expect(screen.getByRole('link',{name:'View results'})).toHaveAttribute('href',`/trainer2/dev/executions/${finishedId}`);
  expect(screen.queryByRole('button',{name:'Start workout'})).toBeNull();
  fireEvent.click(screen.getByRole('button',{name:/Select Upper A, workout 2/}));
  expect(screen.getByText(/Explicitly skipped. The saved prescription/)).toBeVisible();
  expect(screen.getByRole('region',{name:'Planned workout'})).toHaveTextContent(document.occurrences[1].positions[0].exercise.name);
  expect(screen.queryByRole('button',{name:'Start workout'})).toBeNull();expect(fetch).toHaveBeenCalledTimes(1);
});

it('renders long names, zero RIR and assistance semantics from exact targets in designed prescriptions', () => {
  const workout=structuredClone(occurrence), name='Rear foot elevated split squat with an unusually long authored exercise name';
  workout.positions=[workout.positions[0]];workout.positions[0].exercise.name=name;
  workout.positions[0].targets=[{...workout.positions[0].targets[0],rir:'0',reps:{min:8,max:12,basis:'perSide'},measurement:{kind:'assistance',value:'40',unit:'lb',convention:'displayedAssistance',zeroMeaning:'noAssistance'}}];
  render(<PlannedWorkout workout={workout} design />);
  expect(screen.getByRole('heading',{name})).toBeVisible();expect(screen.getByText(/8.*12 reps per side.*0 RIR.*40 lb assistance/)).toBeVisible();
  expect(screen.getByText(/more weight means easier/)).toBeVisible();
});

it('keeps program browsing read-only and session status visible before expansion', () => {
  const document = createHypertrophyPlan();
  const before = JSON.stringify(document);
  const onSelect = vi.fn();
  const read = {
    ...next,
    occurrence: document.occurrences[0],
    occurrences: document.occurrences.map((o, i) => ({
      occurrenceId: o.id,
      name: o.name,
      stageName: document.stages.find(s => s.id === o.stageId)!.name,
      status: i === 0 ? 'Finished' as const : i === 1 ? 'Skipped' as const : 'Pending' as const,
      skip: null,
    })),
  };
  render(<TrainingOverview document={document} next={read} program onSelect={onSelect} />);
  expect(screen.getByRole('heading', { name: v6Shell ? /^Week 1 of \d+/ : studioEnabled ? /^\d+ weeks? of training$/ : 'One clear plan.' })).toBeVisible();
  expect(screen.getByText('Finished', { exact: true })).toBeVisible();
  expect(screen.getByText('Skipped', { exact: true })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: /^Week 2/ }));
  expect(screen.getByRole('heading', { name: 'Week 2 workouts' })).toBeVisible();
  if (v6Shell) {
    expect(screen.getByText('Preview')).toBeVisible();
    expect(screen.queryByRole('link', { name: 'View lineup' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Back to Week 1' }));
    expect(screen.getByRole('heading', { name: 'Week 1 workouts' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'View lineup' })).toHaveAttribute('href', '/trainer2/dev/drafts?planId=' + planId + '&view=train');
  }
  expect(onSelect).not.toHaveBeenCalled();
  expect(JSON.stringify(document)).toBe(before);
  expect(screen.queryByRole('button', { name: 'Start workout' })).toBeNull();
});


it('keeps saved program exercise cards load-free without changing authored targets', () => {
  const workout = createHypertrophyPlan().occurrences[0];
  workout.positions = [workout.positions[0]];
  workout.positions[0].targets[0].measurement = {
    kind: 'assistance', value: '40', unit: 'lb',
    convention: 'displayedAssistance', zeroMeaning: 'noAssistance',
  };
  const before = JSON.stringify(workout);
  const { container } = render(<PlannedWorkout workout={workout} design program />);
  expect(screen.getByRole('heading', { name: workout.positions[0].exercise.name })).toBeVisible();
  expect(screen.getByText('Exercise details')).toBeVisible();
  expect(container).not.toHaveTextContent(/load unspecified|confirm when logging|40 lb|means easier/i);
  expect(container).toHaveTextContent(/reps/);
  const details = container.querySelector('details')!;
  fireEvent.click(details.querySelector('summary')!);
  expect(container).toHaveTextContent(workout.positions[0].role!);
  expect(JSON.stringify(workout)).toBe(before);
});

describe('Retained workout command recovery', () => {
  it('honors an already accepted discard after removing a damaged request and reloading', async () => {
    const value = openExecution();
    const key = 'trainer2-discard:' + accountId + ':' + value.executionId;
    localStorage.setItem(key, '{');
    const discarded = { ...value, lifecycle: 'Discarded', history: [], results: [],
      discard: { actionId: randomUUID(), actorAccountId: accountId, discardedAt: new Date().toISOString() } };
    const fetch = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => response(discarded));
    vi.stubGlobal('fetch', fetch);
    vi.stubGlobal('confirm', () => true);
    const mount = () => render(<Workout accountId={accountId} ownershipEpoch={0} executionId={value.executionId} />);
    const view = mount();
    fireEvent.click(await screen.findByRole('button', { name: 'Discard device copy' }));
    view.unmount();
    mount();
    expect(await screen.findByText(/This attempt was discarded/)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Discard workout' })).toBeNull();
    expect(fetch.mock.calls.every(([, init]) => init.cache === 'no-store' && !init.method)).toBe(true);
  });

  it.each(['finish', 'discard', 'swap', 'add-set', 'add-exercise'])('recovers an unreadable %s without submitting or clearing other data', async kind => {
    const value = openExecution();
    const position = value.initial.positions[1];
    const suffix = kind === 'swap' || kind === 'add-set' ? ':' + position.id : '';
    const key = 'trainer2-' + kind + ':' + accountId + ':' + value.executionId + suffix;
    const unrelated = key + ':other';
    localStorage.setItem(key, kind === 'discard' ? '' : '{');
    localStorage.setItem(unrelated, 'keep');
    const fetch = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => response(value));
    vi.stubGlobal('fetch', fetch);
    const mount = () => render(<Workout accountId={accountId} ownershipEpoch={0} executionId={value.executionId} />);
    const view = mount();
    const remove = await screen.findByRole('button', { name: 'Discard device copy' });
    expect(remove).toBeVisible();
    vi.stubGlobal('confirm', () => true);
    fireEvent.click(remove);
    expect(localStorage.getItem(key)).toBeNull();
    expect(localStorage.getItem(unrelated)).toBe('keep');
    view.unmount();
    fetch.mockImplementation(async () => response({}, 400));
    const offline = mount();
    expect(await screen.findByRole('button', {name: 'Reload workout'})).toBeVisible();
    expect(screen.queryByLabelText('Set 1 Actual reps')).toBeNull();
    offline.unmount();
    fetch.mockImplementation(async () => response(value));
    mount();
    expect(await screen.findByLabelText('Set 1 Actual reps')).toBeEnabled();
    expect(fetch.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false);
  });

  it('preserves the original interrupted START across a conflicting tab copy and checks the server on remount', async () => {
    const key = 'trainer2-start:' + accountId + ':' + planId;
    const fetch = vi.fn().mockResolvedValueOnce(response(next)).mockResolvedValueOnce(response({ uncertain: true }));
    vi.stubGlobal('fetch', fetch);
    const mount = () => render(<Workout accountId={accountId} ownershipEpoch={0} planId={planId} />);
    const first = mount();
    const start = await screen.findByRole('button', {name: 'Start workout'});
    await waitFor(() => expect(start).toBeEnabled());
    fireEvent.click(start);
    await screen.findByRole('button', { name: 'Check again' });
    const original = fetch.mock.calls[1][1].body;
    first.unmount();
    sessionStorage.setItem(key, '{');
    const conflict = mount();
    const discard = await screen.findByRole('button', { name: 'Discard tab copy' });
    vi.stubGlobal('confirm', () => true);
    sessionStorage.setItem(key, 'newer');
    fireEvent.click(discard);
    expect(sessionStorage.getItem(key)).toBe('newer');
    sessionStorage.setItem(key, '{');
    fireEvent.click(discard);
    expect(sessionStorage.getItem(key)).toBeNull();
    expect(localStorage.getItem(key)).toBe(original);
    conflict.unmount();
    fetch.mockResolvedValueOnce(response(next)).mockResolvedValueOnce(response({ uncertain: true }));
    mount();
    fireEvent.click(await screen.findByRole('button', {name: 'Check again'}));
    expect(fetch.mock.calls[2][1]).toEqual({ cache: 'no-store' });
    expect(fetch.mock.calls[3][1].body).toBe(original);
  });
});
