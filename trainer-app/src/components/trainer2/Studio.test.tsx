// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createHypertrophyPlan } from '@/lib/engine/trainer2/plan-builder';
import { SessionReflection, OpeningLoads } from './StudioPreferences';
import { consecutiveHardSessions, openingKey, readOpening, setupKey } from './studio-preferences';
import { WorkoutClock, toggleClock, runningClock } from './WorkoutClock';
import { recordRest } from './rest-state';
import { WorkoutCoach } from './WorkoutCoach';
import { SessionReview } from './SessionReview';
import type { ExecutionRead, NextWorkoutRead } from '@/lib/trainer2-contracts/execution';
import { TrainingOverview } from './TrainingOverview';
import { PlateGuide } from './PlateGuide';
import { defaultRack } from './plate-math';

vi.mock('./studio', () => ({ studioEnabled: true }));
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

it('reads coach evidence on demand and rejects mismatched assignments without issuing a write', async () => {
  const executionId = crypto.randomUUID(), positionId = crypto.randomUUID();
  const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({
    executionId, assignment: { positionId: crypto.randomUUID(), version: 0, actionId: null, contentHash: 'a'.repeat(64) },
    deload: false, exposures: [],
  })));
  vi.stubGlobal('fetch', fetcher);
  render(<WorkoutCoach execution={{ executionId } as ExecutionRead} positionId={positionId} rack={defaultRack} />);
  expect(fetcher).not.toHaveBeenCalled();
  const details = screen.getByText('Coach · working sets').closest('details')!;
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
