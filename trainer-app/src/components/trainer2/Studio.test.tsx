// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createHypertrophyPlan } from '@/lib/engine/trainer2/plan-builder';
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
