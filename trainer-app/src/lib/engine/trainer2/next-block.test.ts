import { expect, it } from 'vitest';
import { createHypertrophyPlan, expandWorkoutDefaults, nextBlockDraft } from './plan-builder';
import { draftDocument } from '../../trainer2-contracts/draft';
import { validateWorkoutDefaults } from './planning';

it('creates an independent editable plan from saved defaults without carrying forward load or identity', () => {
  const document = createHypertrophyPlan();
  const row = document.builder!.workouts[0].rows[0];
  row.sets = 4;
  row.prescription.measurement = { kind: 'externalLoad', unit: 'lb', value: '125', convention: 'barbellTotal', zeroMeaning: 'notAllowed' };
  const source = expandWorkoutDefaults(document);
  const before = JSON.stringify(source);
  const next = draftDocument.parse(nextBlockDraft(source));
  validateWorkoutDefaults(next);
  expect(next.occurrences[0].positions[0].targets).toHaveLength(4);
  expect(next.occurrences[16].positions[0].targets).toHaveLength(2);
  expect(next.occurrences[0].positions[0].targets[0].measurement).toBeNull();
  const oldIds = new Set(before.match(/[a-f0-9-]{36}/g));
  for (const value of JSON.stringify(next).match(/[a-f0-9-]{36}/g) ?? []) expect(oldIds.has(value)).toBe(false);
  expect(JSON.stringify(source)).toEqual(before);
});
