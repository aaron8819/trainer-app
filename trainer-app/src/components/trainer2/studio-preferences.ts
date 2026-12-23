import type { WorkoutIntent } from './training-summary';
import { canonicalJson } from '@/lib/trainer2-contracts/canonical-json';
import { z } from 'zod';

type Position = WorkoutIntent['positions'][number];
export const setupSchema = z.object({
  cue: z.string().max(300), rest: z.enum(['', '0', '60', '90', '120', '180', '240']),
  increment: z.string().refine(value => value === '' ||
    (/^\d+(\.\d+)?$/.test(value) && Number(value) > 0 && Number(value) <= 100 && Number.isInteger(Number(value) * 4))),
});
export const emptySetup = { cue: '', rest: '', increment: '' } as const;
export function studioKey(accountId: string, epoch: number, scope: string) {
  return 'studio:' + JSON.stringify([accountId, epoch, scope]);
}
export function setupKey(account: string, epoch: number, p: Position) {
  const e = p.exercise;
  const identity = e.kind === 'catalogSnapshot'
    ? [e.catalogId, e.catalogVersion, e.variation, e.loadKind, e.convention, e.repBasis, e.equipmentSetup ?? null]
    : [p.id, e.name, e.variation];
  return studioKey(account, epoch, 'setup:' + canonicalJson(identity));
}
export function readSetup(key: string) {
  try { return setupSchema.parse(JSON.parse(localStorage.getItem(key) ?? 'null')); }
  catch { return emptySetup; }
}
export function openingKey(account: string, epoch: number, revision: string, amendment: unknown, p: Position) {
  return studioKey(account, epoch, 'opening:' + canonicalJson(JSON.parse(JSON.stringify([revision, amendment ?? null, p.id, p.exercise, p.targets]))));
}
export function validOpening(value: string, p: Position) {
  const e = p.exercise;
  return e.kind === 'catalogSnapshot' && e.loadKind !== 'bodyweight' &&
    /^(0|[1-9]\d{0,3})(\.\d{1,2})?$/.test(value) &&
    (Number(value) > 0 || e.loadKind !== 'externalLoad' || e.catalogFacts?.externalZeroMeaning === 'validZero');
}
export function readOpening(key: string, p: Position) {
  try {
    const value = sessionStorage.getItem(key);
    return value && validOpening(value, p) ? value : '';
  } catch { return ''; }
}

export const reflectionSchema = z.object({ note: z.string().max(800), rating: z.enum(['Easy', 'Good', 'Hard', 'Too hard']) });
export function readReflection(key: string) {
  try { return reflectionSchema.parse(JSON.parse(localStorage.getItem(key) ?? 'null')); }
  catch { return null; }
}

export function consecutiveHardSessions(account: string, epoch: number, ids: string[]) {
  return ids.length >= 2 && ids.slice(0, 2).every(id => {
    const rating = readReflection(studioKey(account, epoch, 'reflection:' + id))?.rating;
    return rating === 'Hard' || rating === 'Too hard';
  });
}

// Apply device settings to a disposable preview only. Never edit an accepted target.
export function previewRest(workout: WorkoutIntent, account: string, epoch?: number): WorkoutIntent {
  if (epoch === undefined) return workout;
  return { ...workout, positions: workout.positions.map(position => {
    const { rest } = readSetup(setupKey(account, epoch, position));
    return rest ? { ...position, targets: position.targets.map(t => ({ ...t, restSeconds: rest })) } : position;
  }) };
}
