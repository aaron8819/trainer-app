import { expect, it } from 'vitest';
import { createHypertrophyPlan } from './plan-builder';
import { catalog, catalogExercise } from './catalog';
import { seriesAmendment } from './plan-exercise-amendment';

it('changes only selected working rows, retaining existing IDs and halving deload targets', () => {
  const doc = createHypertrophyPlan();
  const before = structuredClone(doc);
  const positions = [4, 8, 12, 16].map(i => ({ occurrenceId: doc.occurrences[i].id, positionId: doc.occurrences[i].positions[0].id }));
  const source = doc.occurrences[4].positions[0].exercise;
  if (source.kind !== 'catalogSnapshot') throw new Error();
  const entry = catalog.find(e => e.id !== source.catalogId && e.repBasis === source.repBasis && e.purpose === source.purpose &&
    !doc.occurrences[4].positions.some(p => p.exercise.kind === 'catalogSnapshot' && p.exercise.catalogId === e.id))!;
  const exercise = catalogExercise(entry);
  const change = { positions, series: { sets: 5, exercise } };
  const generate = () => crypto.randomUUID();
  const { replacements } = seriesAmendment(doc, change, generate);
  expect(doc).toEqual(before);
  expect(replacements.map(r => r.targets.length)).toEqual([5, 5, 5, 3]);
  expect(replacements[0].targets[0].id).toBe(doc.occurrences[4].positions[0].targets[0].id);
  expect(replacements[3].targets[2].rir).toBe('4');
  expect(new Set(replacements.flatMap(r => r.targets.map(t => t.id))).size).toBe(18);
  expect(() => seriesAmendment(doc, { positions, series: { sets: null, exercise: { ...exercise, name: 'fake' } } }, generate)).toThrow();
  doc.occurrences[8].positions[0].targets[0].classification = 'preparation';
  expect(() => seriesAmendment(doc, change, generate)).toThrow();
});
