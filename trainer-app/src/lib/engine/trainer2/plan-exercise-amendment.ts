import type { z } from 'zod';
import type { savedDraftDocument, occurrence } from '../../trainer2-contracts/draft';
import { AMENDMENT_POLICY, type AmendmentContent, type amendmentPosition } from '../../trainer2-contracts/plan-exercise-amendment';
import { canonicalJson } from '../../trainer2-contracts/canonical-json';
import type { SeriesChange, prescriptionChange } from '../../trainer2-contracts/plan-exercise-amendment';
import { catalog, catalogExercise, swapPrescription } from './catalog';
export const BODYWEIGHT_BACK_EXTENSION = 't2:bodyweight-45-degree-back-extension';
export function amendedOccurrence(original: z.infer<typeof occurrence>, amendments: AmendmentContent[]) {
  return { ...original, positions: original.positions.map(p => {
    const replacement = amendments.flatMap(a => a.replacements).filter(r => r.occurrenceId === original.id && r.positionId === p.id).at(-1);
    return replacement ? { ...p, exercise: replacement.exercise, targets: replacement.targets } : p;
  }) };
}
export function pendingBackExtensionPositions(document: z.infer<typeof savedDraftDocument>, unavailable: Set<string>) {
  return document.occurrences.flatMap(o => unavailable.has(o.id) ? [] : o.positions.filter(p =>
    p.exercise.kind === 'catalogSnapshot' && p.exercise.catalogId === BODYWEIGHT_BACK_EXTENSION).map(p => ({ occurrenceId: o.id, positionId: p.id })));
}
export function backExtensionAmendment(document: z.infer<typeof savedDraftDocument>, positions: z.infer<typeof amendmentPosition>[]): AmendmentContent {
  const exercise = catalogExercise(catalog.find(e => e.id === 't2:45-degree-back-extension')!);
  return { policyVersion: AMENDMENT_POLICY, replacements: positions.map(selected => {
    const p = document.occurrences.find(o => o.id === selected.occurrenceId)?.positions.find(p => p.id === selected.positionId);
    if (!p || p.exercise.kind !== 'catalogSnapshot' || p.exercise.catalogId !== BODYWEIGHT_BACK_EXTENSION) throw new Error('INVALID_AMENDMENT_POSITION');
    return { ...selected, exercise, targets: p.targets.map(t => ({ ...swapPrescription(p.exercise, exercise, t), id: t.id })) };
  }) };
}

export function prescriptionAmendment(document: z.infer<typeof savedDraftDocument>, change: z.infer<typeof prescriptionChange>): AmendmentContent {
  const [selection] = change.positions;
  const position = document.occurrences.find(o => o.id === selection.occurrenceId)?.positions.find(p => p.id === selection.positionId);
  if (!position || !position.targets.some(t => t.classification === 'working')) throw new Error('INVALID_AMENDMENT_POSITION');
  return { policyVersion: AMENDMENT_POLICY, replacements: [{ ...selection, exercise: position.exercise,
    targets: position.targets.map(t => t.classification === 'working'
      ? { ...t, reps: { ...t.reps, min: change.min, max: change.max }, restSeconds: String(change.restSeconds) } : t),
  }] };
}

export function seriesAmendment(document: z.infer<typeof savedDraftDocument>, change: SeriesChange,
  targetId: (positionId: string, ordinal: number) => string): AmendmentContent {
  const { exercise, sets } = change.series;
  if (exercise) {
    const entry = exercise.kind === 'catalogSnapshot' && catalog.find(e => e.id === exercise.catalogId);
    if (!entry || canonicalJson(exercise) !== canonicalJson(catalogExercise(entry))) throw new Error('UNKNOWN_CATALOG_ENTRY');
  }
  let key: string | undefined;
  return { policyVersion: AMENDMENT_POLICY, replacements: change.positions.map(selected => {
    const day = document.occurrences.find(o => o.id === selected.occurrenceId);
    const p = day?.positions.find(row => row.id === selected.positionId);
    if (!p?.sourceKey || (key && p.sourceKey !== key) || p.exercise.kind !== 'catalogSnapshot' ||
        !p.targets.length || p.targets.some(t => !t.required || t.classification !== 'working'))
      throw new Error('UNSUPPORTED_POSITION');
    key = p.sourceKey;
    if (exercise && (exercise.kind !== 'catalogSnapshot' || exercise.purpose !== p.exercise.purpose ||
        exercise.repBasis !== p.exercise.repBasis || day!.positions.some(pos =>
          pos.exercise.kind === 'catalogSnapshot' && pos.exercise.catalogId === exercise.catalogId)))
      throw new Error('INCOMPATIBLE_EXERCISE');
    const deload = document.builder?.weeks.find(w => w.stageId === day!.stageId)?.deload;
    const count = sets === null ? p.targets.length : deload ? Math.ceil(sets / 2) : sets;
    const targets = Array.from({ length: count }, (_, i) => {
      const template = p.targets[i] ?? p.targets[p.targets.length - 1];
      return { ...(exercise ? swapPrescription(p.exercise, exercise, template) : template),
        id: p.targets[i]?.id ?? targetId(p.id, i + 1) };
    });
    return { ...selected, exercise: exercise ?? p.exercise, targets };
  }) };
}
