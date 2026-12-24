import { expect, it } from 'vitest';
import { importProgram, programRequest, profileSchema, reviewProposal, ConstraintConflict } from './program-exchange';

const squat = { catalogId: 't2:barbell-back-squat', role: 'Main lift', sets: 3, min: 5, max: 8, restSeconds: 180 };
const input = { context: 'current', version: 1, name: 'My block', workouts: [1,2,3,4].map(i => ({ name: 'Day ' + i, exercises: [squat] })) };

it('builds an independent editable program using Trainer IDs, conventions and deload', () => {
  const raw = JSON.stringify(input);
  const draft = importProgram(raw, 'current');
  expect(draft.occurrences).toHaveLength(20);
  expect(draft.occurrences[0].positions[0].targets).toHaveLength(3);
  expect(draft.occurrences[19].positions[0].targets).toHaveLength(2);
  expect(draft.occurrences[0].id).not.toBe(importProgram(raw, 'current').occurrences[0].id);
  expect(programRequest('Garage gym', 'current')).toContain('Garage gym');
});
it('refuses fabricated IDs, invalid ranges, extra actions, duplicates and incomplete schedules', () => {
  for (const exercises of [[{ ...squat, catalogId: 'fake' }], [{ ...squat, min: 20 }], [squat, squat], [{ ...squat, sets: 0 }]]) {
    expect(() => importProgram(JSON.stringify({ ...input, workouts: input.workouts.map(w => ({ ...w, exercises })) }), 'current')).toThrow();
  }
  for (const value of [{ ...input, context: 'older' }, { ...input, action: 'Activate' }, { ...input, workouts: [] }])
    expect(() => importProgram(JSON.stringify(value), 'current')).toThrow();
});

it('rejects an explicitly excluded barbell and flags volume, time, intensity and rest separately', () => {
  const raw = JSON.stringify({ ...input, workouts: input.workouts.map(w => ({ ...w,
    exercises: [{ ...squat, sets: 6, min: 2, restSeconds: 0 }] })) });
  const check = (profile: unknown, brief = '') => reviewProposal(raw, 'current', profileSchema.parse(profile), brief);
  expect(() => check({}, 'No barbells, limited knee flexion, 60-minute workout limit')).toThrow(ConstraintConflict);
  expect(() => check({ excluded: [squat.catalogId] })).toThrow(ConstraintConflict);
  expect(() => check({ unavailable: ['Barbell'] })).toThrow(ConstraintConflict);
  const warnings = check({ minutes: 4, limitations: 'limited knee flexion' }).warnings.join(' ');
  for (const issue of ['24 sets', 'rest', 'intensity', 'minutes', 'selection', 'knee']) expect(warnings).toContain(issue);
});
