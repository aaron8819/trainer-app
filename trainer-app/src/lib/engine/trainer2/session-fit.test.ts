import { expect, it } from 'vitest';
import { createHypertrophyPlan } from './plan-builder';
import { fitSession } from './session-fit';

function workout() {
  const plan = createHypertrophyPlan().occurrences[0];
  plan.positions = plan.positions.slice(0, 3);
  for (const [i, p] of plan.positions.entries()) {
    p.role = i === 1 ? 'Main lift' : 'Accessory';
    p.targets = p.targets.slice(0, 1);
    p.targets[0].reps.basis = 'total';
    p.targets[0].restSeconds = '60';
    p.targets[0].required = i !== 2;
    if (p.exercise.kind !== 'catalogSnapshot') throw new Error('Expected catalog fixture');
    p.exercise.catalogFacts = { movementPatterns: [], primaryMuscles: ['Group ' + i],
      secondaryMuscles: [], externalZeroMeaning: null, repDefaults: { min: 8, max: 12 } };
  }
  return plan;
}

it('keeps the main lift, then the selected priority, in original order without editing the plan', () => {
  const plan = workout();
  const original = structuredClone(plan);
  const result = fitSession(plan, { minutes: 10, priority: 'Group 2' });
  expect(result.rows.map(row => row.included)).toEqual([false, true, true]);
  expect(result).toMatchObject({ duration: 10, full: 13, sets: 2, total: 3 });
  expect(plan).toEqual(original);
});

it('retains pins over budget and never adds unavailable stations or optional-only work when excluded', () => {
  const plan = workout();
  const choices = new Map([[plan.positions[1].id, 'omit'], [plan.positions[0].id, 'keep']] as const);
  const result = fitSession(plan, { minutes: 5, choices, requiredOnly: true });
  expect(result.duration).toBe(7);
  expect(result.rows.map(r => r.reason)).toEqual(['Pinned', 'Unavailable', 'Optional only']);
});

it('uses per-set timing and omits only the final rest', () => {
  const plan = workout();
  plan.positions[0].targets[0].reps.basis = 'perSide';
  plan.positions[0].targets[0].restSeconds = '120';
  plan.positions[2].targets[0].restSeconds = '600';
  expect(fitSession(plan, { minutes: 30 }).duration).toBe(15);
  expect(fitSession(plan, { minutes: 4 }).duration).toBe(0);
});
