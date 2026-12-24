// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createHypertrophyPlan } from '@/lib/engine/trainer2/plan-builder';
import { orderedWorkoutGroups } from '@/lib/engine/trainer2/ordered-workouts';
import { validateExecutionRead, type NextWorkoutRead } from '@/lib/trainer2-contracts/execution';
import { BlockInsights } from './BlockInsights';
import { catalog, catalogExercise } from '@/lib/engine/trainer2/catalog';
import { v6Shell } from './studio';

vi.mock('@/lib/trainer2-contracts/execution', () => ({
  validateExecutionRead: vi.fn(async value => value),
}));

afterEach(() => { vi.useRealTimers(); cleanup(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

const groups = orderedWorkoutGroups(createHypertrophyPlan());
const occurrence = groups[0].workouts[0].occurrence;
const next: NextWorkoutRead = {
  acceptedSequence: '2', accountId: 'owner', planId: 'plan', revisionId: 'revision',
  instructionEpoch: 0, lifecycle: 'Active', occurrence, execution: null,
  occurrences: [{ occurrenceId: occurrence.id, name: occurrence.name, stageName: 'Week',
    status: 'Finished', executionId: 'execution', skip: null }],
};
const initial = {
  planId: next.planId, revisionId: next.revisionId, occurrence,
  positions: occurrence.positions.map(p => ({
    id: p.id, sourcePositionId: p.id,
    targets: p.targets.map(t => ({ id: t.id, sourceTargetId: t.id })),
  })),
};

it('only reads finished results on demand, checks owner and plan, and retries without publishing mismatches', async () => {
  const execution = { lifecycle: 'Finished', executionId: 'execution', initial, results: [], finish: { finishedAt: '2026-12-14T00:00:00Z' } };
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json({ ...execution, initial: { ...initial, planId: 'other' } }))
    .mockResolvedValueOnce(Response.json(execution));
  vi.stubGlobal('fetch', fetch);
  render(<BlockInsights groups={groups} next={next} weekIndex={0} />);
  expect(fetch).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Compare logged sets'));
  expect(await screen.findByRole('alert')).toBeVisible();
  expect(screen.queryByText('Direct work')).toBeNull();
  expect(fetch).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByText('Retry results'));
  expect(await screen.findByText('Direct work')).toBeVisible();
  expect(fetch).toHaveBeenCalledWith('/api/trainer2/executions/execution?view=insights', expect.objectContaining({ cache: 'no-store' }));
  expect(validateExecutionRead).toHaveBeenCalledWith(execution, 'owner', 'execution');
  fireEvent.change(screen.getByLabelText('Training week'), { target: { value: '1' } });
  const search = screen.getByRole('searchbox');
  fireEvent.change(search, { target: { value: 'unmatched' } });
  expect(screen.getByText(/0 matching workouts/)).toBeVisible();
  fireEvent.change(search, { target: { value: 'squat' } });
  fireEvent.click(screen.getByText(occurrence.name + ' · Week 1'));
  expect(screen.getByText(/Not comparable · No adjacent working session/)).toBeVisible();
  expect(fetch).toHaveBeenCalledTimes(2);
});

it.runIf(v6Shell)('keeps lift history within a workout slot and distinguishes zero from missing load', async () => {
  const weeks = structuredClone(groups);
  const exercise = catalogExercise(catalog.find(e => e.id === 't2:hack-squat-plates-added')!);
  const sessions = [weeks[0].workouts[0], weeks[0].workouts[1], weeks[1].workouts[0]].map(({ occurrence }, i) => {
    const p = occurrence.positions[0];
    p.exercise = exercise;
    p.sourceKey = 'lift';
    const target = p.targets.find(t => t.classification === 'working')!;
    target.measurement = null;
    return { lifecycle: 'Finished', executionId: 'saved-' + i,
      initial: { ...initial, occurrence, positions: occurrence.positions.map(row => ({
        id: row.id, sourcePositionId: row.id, targets: row.targets.map(t => ({ id: t.id, sourceTargetId: t.id })),
      })) },
      results: [{ targetId: target.id, result: { reps: { value: 8, basis: 'total' }, rirSource: 'reported' as const, rir: '0',
        measurement: i === 2 ? null : { kind: 'externalLoad', convention: 'machineAddedPlatesTotal',
          unit: 'lb', value: i ? '999' : '0', zeroMeaning: 'validZero' } } }],
      finish: { finishedAt: '2026-12-1' + i + 'T00:00:00Z' } };
  });
  const occurrences = sessions.map(s => ({ ...next.occurrences[0], executionId: s.executionId, occurrenceId: s.initial.occurrence.id }));
  vi.stubGlobal('fetch', vi.fn(async (url: string) => Response.json(sessions.find(s => url.includes(s.executionId)))));
  const { container } = render(<BlockInsights report groups={weeks} next={{ ...next, occurrences }} weekIndex={1} />);
  fireEvent.change(await screen.findByLabelText('Review period'), { target: { value: '1' } });
  fireEvent.click(container.querySelector('summary strong')!);
  fireEvent.click(screen.getByRole('button', { name: 'Top load' }));
  expect(screen.getByText(/Week 2 · No recorded value/)).toBeVisible();
  expect(screen.queryByRole('button', { name: /999/ })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /0\s*W1/ }));
  expect(screen.getByText(/Week 1 · 0 lb/)).toBeVisible();
  expect(screen.getByText('View workout · Week 1')).toHaveAttribute('href', '/trainer2/dev/executions/saved-0');
});

it('never requests skipped or unfinished workouts', () => {
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  render(<BlockInsights groups={groups} next={{ ...next, occurrences: [
    { ...next.occurrences[0], status: 'Skipped', executionId: null },
    { ...next.occurrences[0], status: 'Pending', executionId: null },
  ] }} weekIndex={0} />);
  expect(screen.getByText(/Finish a workout/)).toBeVisible();
  expect(fetch).not.toHaveBeenCalled();
});

it('recovers a transient Progress read without publishing a failed comparison', async () => {
  const fetch = vi.fn()
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(Response.json({ lifecycle: 'Finished', executionId: 'execution',
      initial, results: [], finish: { finishedAt: '2026-12-14T00:00:00Z' } }));
  vi.stubGlobal('fetch', fetch);
  render(<BlockInsights report groups={groups} next={next} weekIndex={0} />);
  expect(await screen.findByText('What changed?', {}, { timeout: 4000 })).toBeVisible();
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(screen.queryByRole('alert')).toBeNull();
});

it('stops recovering a transient read when the report closes', async () => {
  vi.useFakeTimers();
  const fetch = vi.fn().mockResolvedValue(new Response(null, { status: 503 }));
  vi.stubGlobal('fetch', fetch);
  const view = render(<BlockInsights report groups={groups} next={next} weekIndex={0} />);
  expect(fetch).toHaveBeenCalledTimes(1);
  view.unmount();
  await vi.advanceTimersByTimeAsync(350);
  expect(fetch).toHaveBeenCalledTimes(1);
});
