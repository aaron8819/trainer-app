// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createHypertrophyPlan } from '@/lib/engine/trainer2/plan-builder';
import { SessionReflection, OpeningLoads } from './StudioPreferences';
import { consecutiveHardSessions, openingKey, readOpening, setupKey } from './studio-preferences';
import { WorkoutClock, toggleClock, runningClock } from './WorkoutClock';
import { recordRest } from './rest-state';
import { WorkoutCoach } from './WorkoutCoach';
import { ActiveWorkout } from './ActiveWorkout';
import { SessionBudget } from './SessionBudget';
import { SessionReview } from './SessionReview';
import type { ExecutionRead, NextWorkoutRead } from '@/lib/trainer2-contracts/execution';
import { TrainingOverview } from './TrainingOverview';
import { PlateGuide } from './PlateGuide';
import { defaultRack } from './plate-math';

vi.mock('./studio', () => ({ studioEnabled: true, pilotLogger: false, v6Shell: false, v6Logger: false }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it('previews every workout in the week without changing the saved prescription', () => {
  const document = createHypertrophyPlan();
  const original = JSON.stringify(document);
  const next: NextWorkoutRead = {
    acceptedSequence: '2', accountId: 'owner', planId: 'plan', revisionId: 'revision',
    instructionEpoch: 0, lifecycle: 'Active', occurrence: document.occurrences[0], execution: null,
    occurrences: document.occurrences.map(o => ({
      occurrenceId: o.id, name: o.name, stageName: 'Week', status: 'Pending', skip: null,
    })),
  };
  const week = document.occurrences.filter(o => o.stageId === next.occurrence!.stageId);
  const view = render(<TrainingOverview document={document} next={next} />);
  for (const workout of week) {
    view.rerender(<TrainingOverview document={document} next={next} selectedId={workout.id} />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(workout.name);
    fireEvent.click(screen.getByText(/Time check/));
    fireEvent.change(screen.getByLabelText(/Time available/), { target: { value: '20' } });
    expect(screen.getByText(/over budget|to spare/)).toBeVisible();
  }
  expect(screen.getByText('Block progress')).toBeVisible();
  expect(JSON.stringify(document)).toBe(original);
});
it('only applies a load after explicit selection of a reachable total', () => {
  const apply = vi.fn();
  render(<PlateGuide weight="101" rack={defaultRack} onApply={apply} />);
  expect(screen.getByRole('button', { name: 'Use weight' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: '100 lb' }));
  expect(apply).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Use 100 lb' }));
  expect(apply).toHaveBeenCalledWith(100, defaultRack);
});

it('reviews corrected reps by execution target and leaves unrecorded sets separate', () => {
  const workout = createHypertrophyPlan().occurrences[0];
  workout.positions = workout.positions.slice(0, 1);
  const position = workout.positions[0];
  position.targets = position.targets.slice(0, 2);
  for (const target of position.targets) target.classification = 'working';
  const { min, basis } = position.targets[0].reps;
  const execution = {
    lifecycle: 'Finished', initial: { occurrence: workout,
      positions: [{ id: 'p', sourcePositionId: position.id,
        targets: position.targets.map((t, i) => ({ id: String(i), sourceTargetId: t.id })) }] },
    results: [{ targetId: '0', version: 2, result: { reps: { value: min, basis } } }],
  } as unknown as ExecutionRead;
  render(<SessionReview execution={execution} />);
  expect(screen.getByLabelText('Session review')).toHaveTextContent('1 of 2 in range · 1 without comparable reps');
});

it('reads coach evidence automatically and rejects mismatched assignments without issuing a write', async () => {
  const executionId = crypto.randomUUID(), positionId = crypto.randomUUID();
  const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({
    executionId, assignment: { positionId: crypto.randomUUID(), version: 0, actionId: null, contentHash: 'a'.repeat(64) },
    deload: false, exposures: [],
  })));
  vi.stubGlobal('fetch', fetcher);
  render(<WorkoutCoach execution={{ executionId } as ExecutionRead} positionId={positionId} rack={defaultRack} />);
  const details = document.querySelector('details[data-coach]') as HTMLDetailsElement;
  details.open = true;
  fireEvent(details, new Event('toggle'));
  expect(await screen.findByText(/Comparison unavailable/)).toBeVisible();
  expect(fetcher).toHaveBeenCalledExactlyOnceWith('/api/trainer2/executions/' + executionId +
    '/history?view=coach&positionId=' + positionId, { signal: expect.anything(), cache: 'no-store' });
});

it('binds openings to account, ownership, target and amendment without a write command', () => {
  const workout = createHypertrophyPlan().occurrences[0];
  const p = workout.positions[0];
  const next = { accountId: 'test', revisionId: 'r' } as NextWorkoutRead;
  const fetcher = vi.fn();
  vi.stubGlobal('fetch', fetcher);
  render(<OpeningLoads next={next} epoch={2} workout={workout} />);
  fireEvent.click(screen.getByText('Choose starting weights'));
  fireEvent.change(screen.getAllByRole('textbox')[0], { target: { value: '135' } });
  fireEvent.click(screen.getByText('Choose load'));
  const key = openingKey('test', 2, 'r', null, p);
  expect(readOpening(key, p)).toBe('135');
  expect(readOpening(openingKey('test', 2, 'r', { version: 1 }, p), p)).toBe('');
  expect(readOpening(openingKey('test', 3, 'r', null, p), p)).toBe('');
  expect(setupKey('test', 2, p)).not.toBe(setupKey('other', 2, p));
  p.targets[0].reps.min++;
  expect(readOpening(openingKey('test', 2, 'r', null, p), p)).toBe('');
  expect(fetcher).not.toHaveBeenCalled();
  sessionStorage.clear();
});

it('keeps hard ratings device-local and requires adjacent finished sessions', () => {
  for (const id of ['a','b']) {
    const view = render(<SessionReflection account="owner" epoch={3} id={id} />);
    fireEvent.click(screen.getByText('Hard'));
    fireEvent.click(screen.getByText('Save reflection'));
    view.unmount();
  }
  expect(consecutiveHardSessions('owner', 3, ['a','b'])).toBe(true);
  expect(consecutiveHardSessions('owner', 3, ['a','x','b'])).toBe(false);
  expect(consecutiveHardSessions('owner', 4, ['a','b'])).toBe(false);
  localStorage.clear();
});

it('freezes remaining rest, honors off, and never restarts on an exact replay', () => {
  const row = { version: 1, actionId: 'first', result: {}, recordedAt: new Date(0).toISOString() } as Parameters<typeof recordRest>[1];
  const rest = recordRest(null, row, true, 1000, 60);
  const paused = toggleClock(runningClock, rest, 21000);
  const resumed = toggleClock(paused.clock, paused.rest, 51000);
  expect(resumed.rest?.deadline).toBe(91000);
  expect(resumed.clock.excluded).toBe(30000);
  const newer = { ...rest!, event: 'other' };
  expect(toggleClock(paused.clock, rest, 51000, newer).rest).toBe(newer);
  render(<WorkoutClock started={new Date(1000).toISOString()} clock={{ ...resumed.clock, pausedAt: 61000 }} onToggle={() => {}} />);
  expect(screen.getByRole('button', { name: 'Resume timers' })).toHaveTextContent('Paused · 0:30');
  expect(recordRest(resumed.rest, row, true, 53000)).toBe(resumed.rest);
  expect(recordRest(null, row, true, 1000, 0)?.deadline).toBe(1000);
});

it('moves personal entries only for the same owner and never replaces existing ratings', async () => {
  const { personalArchive, restorePersonal } = await import('./PersonalBackup');
  const { studioKey } = await import('./studio-preferences');
  const key = studioKey('owner', 2, 'reflection:one');
  const entry = JSON.stringify({ rating: 'Good', note: 'Kept tempo' });
  localStorage.setItem(key, entry);
  localStorage.setItem(studioKey('other', 2, 'reflection:one'), entry);
  localStorage.setItem(studioKey('owner', 2, 'opening:one'), '150');
  const data = personalArchive('owner', 2);
  expect(data.entries).toEqual([['reflection:one', entry]]);
  expect(() => restorePersonal(data, 'other', 2)).toThrow();
  expect(() => restorePersonal(data, 'owner', 3)).toThrow();
  expect(() => restorePersonal({ ...data, entries: [['opening:one', '150']] }, 'owner', 2)).toThrow();
  localStorage.clear();
  expect(restorePersonal(data, 'owner', 2)).toBe(1);
  expect(restorePersonal(data, 'owner', 2)).toBe(0);
  expect(localStorage.getItem(key)).toBe(entry);
  localStorage.clear();
});

it('shows only comparable first working sets and never borrows from a later set', async () => {
  const { openingReference } = await import('./OpeningReference');
  const position = createHypertrophyPlan().occurrences[0].positions[0];
  const target = position.targets[0];
  target.classification = 'working';
  target.measurement = { kind: 'externalLoad', convention: 'barbellTotal', value: '95', unit: 'lb', zeroMeaning: 'notAllowed' };
  const result = { measurement: target.measurement, reps: { value: 8, basis: target.reps.basis }, rir: '2' };
  const set = { target, planned: true, result };
  const session = { id: 'o', executionId: 'e', finishedAt: '', lifts: [{ position, sets: [set], logged: 1 }] };
  expect(openingReference(session, position)?.reps).toBe(8);
  const legacy = structuredClone(position);
  if (legacy.exercise.kind !== 'catalogSnapshot') throw new Error('Expected catalog position');
  delete legacy.exercise.catalogFacts;
  legacy.exercise.loadKind = 'externalLoad';
  legacy.exercise.convention = 'barbellTotal';
  legacy.targets[0].measurement = null;
  const history = { ...session, lifts: [{ ...session.lifts[0], position: legacy }] };
  expect(openingReference(history, legacy)?.load).toBe('95 lb barbell total');
  result.measurement.value = '0';
  expect(openingReference(history, legacy)).toBeNull();
  result.measurement.value = '95';
  result.measurement.convention = 'machineDisplayed';
  expect(openingReference(history, legacy)).toBeNull();
  result.measurement.convention = 'barbellTotal';
  expect(openingReference(session, { ...position, sourceKey: 'another' })).toBeNull();
  expect(openingReference({ ...session, lifts: [{ ...session.lifts[0], sets: [{ ...set, result: null }, set] }] }, position)).toBeNull();
});

it('puts Train selection first and leaves the full workout intact after a time preview', () => {
  const document = createHypertrophyPlan();
  const next: NextWorkoutRead = {
    acceptedSequence: '2', accountId: 'owner', planId: 'plan', revisionId: 'revision',
    instructionEpoch: 0, lifecycle: 'Active', occurrence: document.occurrences[0], execution: null,
    occurrences: document.occurrences.map(o => ({
      occurrenceId: o.id, name: o.name, stageName: 'Week', status: 'Pending', skip: null,
    })),
  };
  const select = vi.fn();
  render(<TrainingOverview studioView="train" document={document} next={next} onSelect={select}
    selectedId={next.occurrence!.id} preview={<button>Start workout</button>} />);
  const choices = screen.getAllByRole('button', { name: /^Select / });
  expect(screen.getAllByRole('button')[0]).toBe(choices[0]);
  fireEvent.click(choices[1]);
  expect(select).toHaveBeenCalledWith(document.occurrences[1].id);
  fireEvent.click(screen.getByText(/Time check/));
  fireEvent.change(screen.getByLabelText(/Time available/), { target: { value: '20' } });
  expect(screen.getByText(/Preview only/)).toHaveTextContent('full workout (13 sets)');
});

it('leads with above-range work without a zero score', () => {
  const workout = createHypertrophyPlan().occurrences[0];
  workout.positions = workout.positions.slice(0, 1);
  const p = workout.positions[0];
  const execution = {
    lifecycle: 'Finished', initial: { occurrence: workout, positions: [{
      id: 'p', sourcePositionId: p.id, targets: p.targets.map(t => ({ id: t.id, sourceTargetId: t.id })),
    }] },
    results: p.targets.map(t => ({ targetId: t.id, result: { reps: { value: t.reps.max + 1, basis: t.reps.basis }, rir: '2' } })),
  } as unknown as ExecutionRead;
  render(<SessionReview execution={execution} />);
  expect(screen.getByText('3 sets logged')).toBeVisible();
  expect(screen.getByText('3 above range')).toBeVisible();
  expect(screen.queryByText(/0 of 3/)).toBeNull();
});

it.each([0, 1])('preserves the full count with %i required sets in the preview', required => {
  const workout = createHypertrophyPlan().occurrences[0];
  workout.positions = workout.positions.slice(0, 1);
  workout.positions[0].targets.forEach((target, i) => { target.required = i < required; });
  render(<SessionBudget workout={workout} />);
  fireEvent.click(screen.getByText(/Time check/));
  fireEvent.click(screen.getByLabelText('Estimate required sets only'));
  expect(screen.getByText(/Preview only/)).toHaveTextContent('full workout (3 sets)');
  expect(screen.getByText(required ? /1 of 1 sets/ : /No exercises fit/)).toBeVisible();
});

it.each([
  { limited: false, nextCursor: crypto.randomUUID(), label: 'Check older' },
  { limited: true, nextCursor: null, label: 'Limited history' },
  { limited: false, nextCursor: null, label: 'No match' },
])('labels an empty history page as $label', async ({ limited, nextCursor, label }) => {
  const occurrence = createHypertrophyPlan().occurrences[0];
  const executionId = crypto.randomUUID();
  const positions = occurrence.positions.map(p => ({
    id: crypto.randomUUID(), sourcePositionId: p.id,
    targets: p.targets.map(t => ({ id: crypto.randomUUID(), sourceTargetId: t.id })),
  }));
  const execution = { executionId, lifecycle: 'Open', results: [], contentHash: 'a'.repeat(64),
    initial: { accountId: 'owner', occurrence, positions } } as unknown as ExecutionRead;
  vi.stubGlobal('fetch', vi.fn().mockImplementation(async () => Response.json({
    executionId, positionId: positions[0].id, assignment: { positionId: positions[0].id, version: 0, actionId: null, contentHash: execution.contentHash }, limited, nextCursor, sessions: [],
  })));
  render(<ActiveWorkout execution={execution} ownershipEpoch={0} locked={false} inputStates={{}}
    onInputState={vi.fn()} refresh={vi.fn()} refreshExecution={async () => execution} />);

  expect(await screen.findByText(label)).toBeInTheDocument();
});

it.each(['matched', 'remote swap', 'swap before older page'])('binds history and repeat to the active assignment · %s', async scenario => {
  const occurrence = createHypertrophyPlan().occurrences[0];
  const executionId = crypto.randomUUID();
  const positions = occurrence.positions.map(p => ({
    id: crypto.randomUUID(), sourcePositionId: p.id,
    targets: p.targets.map(t => ({ id: crypto.randomUUID(), sourceTargetId: t.id })),
  }));
  const execution = { executionId, lifecycle: 'Open', results: [], contentHash: 'a'.repeat(64),
    initial: { accountId: 'owner', occurrence, positions } } as unknown as ExecutionRead;
  const { exercise, targets } = occurrence.positions[0];
  if (exercise.kind !== 'catalogSnapshot') throw new Error('Expected a catalog squat');
  const finishedAt = new Date().toISOString();
  const positionId = positions[0].id;
  const result = { measurement: { kind: 'externalLoad', convention: 'barbellTotal', unit: 'lb', value: '155',
    zeroMeaning: exercise.catalogFacts?.externalZeroMeaning ?? 'validZero' },
    reps: { value: 6, basis: targets[0].reps.basis }, rir: '3' };
  const assignment = { positionId, version: 0, actionId: null, contentHash: execution.contentHash };
  const swapped = { ...assignment, version: 1, actionId: crypto.randomUUID() };
  const fetcher = vi.fn(async (url: string) => Response.json(url.includes('view=coach') ? {
    executionId, assignment: { positionId, version: 0, actionId: null, contentHash: execution.contentHash },
    deload: false, exposures: [{ finishedAt, sets: targets.map(target => ({ target, result })) }],
  } : { executionId, positionId, assignment: scenario === 'remote swap' || url.includes('cursor=') ? swapped : assignment, limited: false, nextCursor: crypto.randomUUID(),
    sessions: [{ executionId: crypto.randomUUID(), workoutName: 'Lower', finishedAt, deload: false,
      sets: targets.map((_, i) => ({ number: i + 1, result })) }] }));
  vi.stubGlobal('fetch', fetcher);
  render(<ActiveWorkout execution={execution} ownershipEpoch={0} locked={false} inputStates={{}}
    onInputState={vi.fn()} refresh={vi.fn()} refreshExecution={async () => execution} />);
  if (scenario !== 'remote swap') {
    expect(await screen.findByText('155 × 7')).toBeVisible();
    expect(screen.getByText('19 total reps').closest('summary')).toHaveAccessibleName(/19 total reps/);
  }
  expect(fetcher.mock.calls.some(([url]) => url.includes('view=assigned'))).toBe(true);
  if (scenario === 'swap before older page') {
    expect(await screen.findByText('Repeat last')).toBeVisible();
    fireEvent.click(screen.getByText('History', { selector: 'button' }));
    fireEvent.click(screen.getByText('Load older workouts'));
  }
  if (scenario !== 'matched') {
    expect(await screen.findByText('Reload workout')).toBeInTheDocument();
    expect(screen.queryByText('Repeat last')).toBeNull();
    expect(screen.queryByText('155 lb × 6')).toBeNull();
    expect(screen.queryByText('155 × 7')).toBeNull();
    expect(screen.getByLabelText('Set 1 Actual reps')).toBeDisabled();
    return;
  }
  expect(screen.getByLabelText('Select set 1')).toHaveAccessibleDescription(/Last time 155 lb × 6. Today 155 × 7. RIR 3/);
  fireEvent.click(screen.getByText('Note'));
  fireEvent.change(screen.getByLabelText(/Workout note/), { target: { value: 'Check stance' } });
  fireEvent.click(screen.getByText('Repeat last'));
  expect(screen.getByLabelText('Set 1 Actual load')).toHaveValue('155');
  expect(screen.getByText('155 × 6 · 3 RIR')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Log set' })).toHaveAccessibleDescription('Set 1. 155 lb for 6 reps. 3 RIR.');
  expect(screen.queryByText('Repeat last')).toBeNull();
  expect(fetcher).toHaveBeenCalledTimes(2);
  sessionStorage.clear();
});
