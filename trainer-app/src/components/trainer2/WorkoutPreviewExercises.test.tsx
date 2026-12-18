import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { createHypertrophyPlan } from '@/lib/engine/trainer2/plan-builder';
import { WorkoutPreviewExercises } from './WorkoutPreviewExercises';

afterEach(cleanup);
it('shows prescriptions without load and expands only authored exercise details', () => {
  const workout = createHypertrophyPlan().occurrences[0];
  const first = workout.positions[0];
  const authored = { ...workout, positions: [{ ...first, targets: first.targets.map(target => ({
    ...target, measurement: { kind: 'externalLoad' as const, convention: 'perImplement' as const,
      zeroMeaning: 'notAllowed' as const, value: '123.456', unit: 'lb' as const },
  })) }] };
  const before = JSON.stringify(authored);
  const view = render(<WorkoutPreviewExercises workout={authored} />);
  expect(view.container.textContent).not.toMatch(/123\.456|lb|kg|load unspecified/i);
  expect(view.container.querySelector('summary')).toHaveTextContent(/reps/);
  fireEvent.click(screen.getByRole('button', { name: 'Expand all' }));
  expect(view.container.querySelector('details')).toHaveAttribute('open');
  expect(screen.getByRole('button', { name: 'Collapse all' })).toHaveAttribute(
    'aria-expanded', 'true');
  fireEvent.click(screen.getByRole('button', { name: 'Collapse all' }));
  expect(view.container.querySelector('details')).not.toHaveAttribute('open');
  expect(JSON.stringify(authored)).toBe(before);
});
it('explains the setup and effort without flattening mixed prescriptions', () => {
  const workout = createHypertrophyPlan().occurrences[0];
  const first = workout.positions[0];
  const target = { ...first.targets[0], rir: '2', restSeconds: '90' };
  const position = { ...first, targets: [target], exercise: {
    kind: 'catalogSnapshot' as const, catalogVersion: 1 as const,
    catalogId: 't2:incline-dumbbell-bench-press', name: 'Incline Dumbbell Bench Press',
    equipment: ['Dumbbell', 'Bench'], variation: '', purpose: '',
    repBasis: 'total' as const, loadKind: 'externalLoad' as const, convention: 'perImplement' as const,
  } };
  const view = render(<WorkoutPreviewExercises workout={{ ...workout, positions: [position] }} />);
  fireEvent.click(screen.getByRole('button', { name: 'Expand all' }));
  expect(screen.getByText('Chest, Triceps')).toBeVisible();
  expect(screen.getByText('Front Delts')).toBeVisible();
  expect(screen.getByText('Dumbbell · Bench')).toBeVisible();
  expect(screen.getByText('Weight of one dumbbell')).toBeVisible();
  expect(screen.getByText('2 reps in reserve per set')).toBeVisible();
  expect(screen.getByText('90 seconds between sets')).toBeVisible();
  view.rerender(<WorkoutPreviewExercises workout={{ ...workout, positions: [{
    ...position, targets: [target, { ...target, rir: '1', restSeconds: null }],
  }] }} />);
  expect(screen.queryByText('Effort')).toBeNull();
  expect(screen.queryByText('Rest')).toBeNull();
  expect(view.container.querySelector('summary')).toHaveTextContent(/2 RIR.*1 RIR/);
});
