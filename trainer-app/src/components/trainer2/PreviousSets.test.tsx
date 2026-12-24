import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { createHypertrophyPlan } from '@/lib/engine/trainer2/plan-builder';
import type { NextWorkoutRead } from '@/lib/trainer2-contracts/execution';
import { OpeningReference, PreviousWorkoutProvider } from './OpeningReference';
import { WorkoutPreviewExercises } from './WorkoutPreviewExercises';

vi.mock('@/lib/trainer2-contracts/execution', () => ({
  validateExecutionRead: async (saved: unknown) => saved,
}));

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it('shares the last finished workout, preserves set numbers and hides unrelated history', async () => {
  const prior = createHypertrophyPlan().occurrences[0];
  const workout = { ...prior, id: 'today' };
  const next = {
    accountId: 'account', planId: 'plan', revisionId: 'revision',
    effectiveOccurrences: [prior, { ...prior, id: 'skip' }, workout],
    occurrences: [{ occurrenceId: prior.id, status: 'Finished', executionId: 'saved' },
      { occurrenceId: 'skip', status: 'Skipped' }],
  } as unknown as NextWorkoutRead;
  const positions = prior.positions.map(p => ({ id: p.id, sourcePositionId: p.id,
    targets: p.targets.map(t => ({ id: t.id, sourceTargetId: t.id })) }));
  const saved = {
    executionId: 'saved', lifecycle: 'Finished', finish: { finishedAt: '2026-02-15T12:00:00Z' },
    initial: { accountId: 'account', planId: 'plan', revisionId: 'revision', occurrence: prior, positions },
    additions: [{ content: { positionId: positions[0].id, target: { ...prior.positions[0].targets[0], id: 'extra' }, ordinal: 1 } }],
    history: [{ targetId: positions[0].targets[0].id, result: { reps: { value: 99, basis: 'total' } } }],
    results: [
      { targetId: positions[0].targets[1].id, result: null },
      { targetId: 'extra', result: { measurement: null, reps: { value: 7, basis: 'perSide' }, rir: null } },
      { targetId: positions[0].targets[0].id, result: { measurement: { kind: 'externalLoad', convention: 'perImplement',
        value: '47.5', unit: 'lb' }, reps: { value: 12, basis: 'total' }, rir: '0' } },
      { targetId: positions[1].targets[0].id, result: { measurement: { kind: 'assistance', value: '30', unit: 'lb' },
        reps: { value: 8, basis: 'total' }, rir: '2' } },
    ],
  };
  const fetch = vi.fn(async () => Response.json(saved));
  vi.stubGlobal('fetch', fetch);
  const preview = (current: typeof workout) => <PreviousWorkoutProvider next={next} workout={current}>
    <OpeningReference next={next} workout={current} focus={current.positions[0]} />
    <WorkoutPreviewExercises workout={current} />
  </PreviousWorkoutProvider>;
  const view = render(preview(workout));
  fireEvent.click(screen.getByRole('button', { name: 'Expand all' }));
  const tables = await screen.findAllByRole('table', { name: /Previous session/ });
  expect(tables).toHaveLength(2);
  const rows = within(tables[0]).getAllByRole('row');
  expect(rows).toHaveLength(3);
  const cells = (row: HTMLElement) => Array.from(row.children, cell => cell.textContent);
  expect(cells(rows[1])).toEqual(['1', '47.5 lb per implement', '12', '0 (unconfirmed)']);
  expect(cells(rows[2])).toEqual([String(positions[0].targets.length + 1), '—', '7 per side', '—']);
  expect(tables[1]).toHaveTextContent('30 lb assistance');
  expect(fetch).toHaveBeenCalledWith('/api/trainer2/executions/saved?view=insights', expect.objectContaining({ cache: 'no-store' }));
  const changed = structuredClone(workout);
  changed.positions[0].exercise.variation = 'different';
  view.rerender(preview(changed));
  expect(screen.getAllByRole('table')).toHaveLength(1);
  expect(fetch).toHaveBeenCalledTimes(1);
});
