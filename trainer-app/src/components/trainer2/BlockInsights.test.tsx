// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createHypertrophyPlan } from '@/lib/engine/trainer2/plan-builder';
import { orderedWorkoutGroups } from '@/lib/engine/trainer2/ordered-workouts';
import { validateExecutionRead, type NextWorkoutRead } from '@/lib/trainer2-contracts/execution';
import { BlockInsights } from './BlockInsights';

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
