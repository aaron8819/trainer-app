import type { DraftDocument } from '../../trainer2-contracts/draft';
import type { PerformedResult } from '../../trainer2-contracts/set-results';
import { canonicalJson } from '../../trainer2-contracts/canonical-json';
type Position = DraftDocument['occurrences'][number]['positions'][number];
// New catalog definitions carry their reviewed recording policy. Legacy snapshots
// and authored descriptions retain the released free-evidence behavior.
export function compatibleCatalogResult(result: PerformedResult | null, exercise: Position['exercise']) {
  if (!result || exercise.kind !== 'catalogSnapshot' || !exercise.catalogFacts) return true;
  const m = result.measurement ?? result.loggingOptions;
  return (!result.reps || result.reps.basis === exercise.repBasis) && (!m ||
    (m.kind === exercise.loadKind && m.convention === exercise.convention &&
      (m.kind !== 'externalLoad' || m.zeroMeaning === exercise.catalogFacts.externalZeroMeaning)));
}
export function sameLoggingExercise(a: Position['exercise'], b: Position['exercise']) {
  return a.kind === 'catalogSnapshot' && b.kind === 'catalogSnapshot' &&
    a.catalogId === b.catalogId && a.catalogVersion === b.catalogVersion && a.variation === b.variation &&
    a.loadKind === b.loadKind && a.convention === b.convention && a.repBasis === b.repBasis &&
    a.catalogFacts?.externalZeroMeaning === b.catalogFacts?.externalZeroMeaning &&
    canonicalJson(a.equipmentSetup ?? null) === canonicalJson(b.equipmentSetup ?? null) &&
    JSON.stringify([...a.equipment].sort()) === JSON.stringify([...b.equipment].sort());
}
export function compatibleLoggingLoad(m: PerformedResult['measurement'], target: Position['targets'][number], exercise: Position['exercise']) {
  if (!m) return false;
  const expected = target.measurement;
  if (expected) return m.kind === expected.kind && m.convention === expected.convention &&
    (m.kind !== 'externalLoad' || expected.kind !== 'externalLoad' || m.zeroMeaning === expected.zeroMeaning);
  return exercise.kind === 'catalogSnapshot' && m.kind === exercise.loadKind && m.convention === exercise.convention &&
    (m.kind !== 'externalLoad' || m.zeroMeaning === (exercise.catalogFacts?.externalZeroMeaning ?? 'validZero'));
}
// A custom row has no global identity. Only an unchanged, keyed row in the
// same plan can borrow performance evidence; never compare labels alone.
export function hasComparableExercise(position: Position, planId?: string | null) {
  return position.exercise.kind === 'catalogSnapshot' || (!!planId && !!position.sourceKey);
}

export function samePerformancePosition(a: Position, b: Position, planId?: string | null, sourcePlanId?: string | null) {
  if (a.exercise.kind === 'catalogSnapshot' || b.exercise.kind === 'catalogSnapshot') return sameLoggingExercise(a.exercise, b.exercise);
  return !!planId && planId === sourcePlanId && !!a.sourceKey && sameSetOptionsPosition(a, b);
}

type MeasurementSetup = NonNullable<PerformedResult['measurement'] | PerformedResult['loggingOptions']>;
export function sameMeasurementSetup(a: MeasurementSetup, b: MeasurementSetup) {
  return a.kind === b.kind && a.convention === b.convention &&
    (a.kind !== 'externalLoad' || (b.kind === 'externalLoad' && a.zeroMeaning === b.zeroMeaning));
}

// Custom suggestions need an explicit prescription or remembered setup. The
// latter is read from a logged set, not inferred from a name or an old weight.
export function compatibleStartingLoad(m: PerformedResult['measurement'], target: Position['targets'][number], exercise: Position['exercise'], options?: MeasurementSetup | null) {
  if (exercise.kind === 'catalogSnapshot' || target.measurement) return compatibleLoggingLoad(m, target, exercise);
  return !!m && !!options && sameMeasurementSetup(m, options);
}

// Presentation only. Never write a rounded display value back over an unchanged measurement.
// The international avoirdupois pound is exactly 0.45359237 kg.
export function pounds(value: string, unit: 'kg' | 'lb') {
  if (unit === 'lb') return value;
  const converted = Number(value) / 0.45359237;
  const rounded = Math.round(converted * 100) / 100;
  // A positive supported kg decimal must never display as zero.
  return String(rounded || (converted > 0 ? Math.round(converted * 1e6) / 1e6 : 0));
}
// Equipment increments govern deliberate adjustments, never quantize a reference load.
export function startingPounds(m: NonNullable<PerformedResult['measurement']>) {
  return 'value' in m ? pounds(m.value, m.unit) : null;
}

// Options are presentation defaults derived from confirmed results, not plan edits.
// Authored exercises have no catalog identity: require the same program at the
// caller, an exact description, and an unambiguous match (or stable row key).
export function sameSetOptionsPosition(a: Position, b: Position) {
  if (a.exercise.kind === 'catalogSnapshot' || b.exercise.kind === 'catalogSnapshot')
    return sameLoggingExercise(a.exercise, b.exercise);
  return canonicalJson(a.exercise) === canonicalJson(b.exercise) &&
    (!(a.sourceKey || b.sourceKey) || a.sourceKey === b.sourceKey);
}
export function compatibleSetOptions(result: PerformedResult, target: Position['targets'][number], exercise: Position['exercise']) {
  if (!compatibleCatalogResult(result, exercise)) return false;
  // Explicit prescription semantics take priority; flexible authored/legacy
  // forms may otherwise remember the user's recorded counting/loading basis.
  return !target.measurement || ((!result.reps || result.reps.basis === target.reps.basis) &&
    compatibleLoggingLoad(result.measurement, target, exercise));
}
