import { markDeloads } from './history-deload';
import { executionPositions } from '../../engine/trainer2/execution-targets';
import { currentAssignment, effectiveOccurrence } from '../../engine/trainer2/exercise-swap';
import { hasComparableExercise, samePerformancePosition, compatibleStartingLoad, sameMeasurementSetup, sameSetOptionsPosition } from '../../engine/trainer2/logging-prefill';
import type { Prisma } from '@prisma/client';
import type { ExecutionRead } from '../../trainer2-contracts/execution';
import type { PerformedResult } from '../../trainer2-contracts/set-results';
import { canonicalJson } from '../../trainer2-contracts/canonical-json';
import { readExecution } from './execution';
import type { ServerPrincipal } from './principal';

type Position = ExecutionRead['initial']['occurrence']['positions'][number];
function ownsCustomResult(source: ExecutionRead, positionId: string, result: ExecutionRead['results'][number]) {
  const assignment = currentAssignment(source, positionId);
  return result.assignment ? canonicalJson(result.assignment) === canonicalJson(assignment) : assignment.version === 0;
}

type PositionMatch = { status: 'none' } | { status: 'ambiguous' } | { status: 'unique'; position: Position };

function resolvePreviousPosition(current: Position, source: Position[], planId?: string | null, sourcePlanId?: string | null): PositionMatch {
  const matches = source.filter(position => samePerformancePosition(current, position, planId, sourcePlanId));
  if (matches.length === 0) return { status: 'none' };
  if (matches.length > 1) return { status: 'ambiguous' };
  return { status: 'unique', position: matches[0] };
}
export function compatiblePrevious(current: Position, source: Position, result: PerformedResult, currentResults: PerformedResult[] = []) {
  const a = current.exercise, b = source.exercise;
  if (a.kind !== 'catalogSnapshot' || b.kind !== 'catalogSnapshot' || canonicalJson(a) !== canonicalJson(b)) return false;
  // Missing measurements cannot establish comparability. Never infer a custom identity from a name.
  if (!result.reps || !result.measurement) return false;
  // Both supported numeric units measure mass; the UI converts kg to lb without changing source evidence.
  const observed = currentResults.filter(r => r.reps || r.measurement);
  if (observed.length) return observed.some(r => (!r.reps || r.reps.basis === result.reps!.basis) && (!r.measurement ||
    (r.measurement.kind === result.measurement!.kind && r.measurement.convention === result.measurement!.convention)));
  if (result.reps.basis !== a.repBasis || result.measurement.kind !== a.loadKind || result.measurement.convention !== a.convention) return false;
  return current.targets.some(t => t.reps.basis === result.reps!.basis && (!t.measurement ||
    (t.measurement.kind === result.measurement!.kind && t.measurement.convention === result.measurement!.convention)));
}

export function compatibleCustomHistory(current: Position, result: PerformedResult, currentResults: PerformedResult[] = []) {
  if (!result.reps || !result.measurement) return false;
  const observed = currentResults.filter(r => r.reps || r.measurement || r.loggingOptions);
  if (observed.length) return observed.some(r => {
    const setup = r.measurement ?? r.loggingOptions;
    return (!r.reps || r.reps.basis === result.reps!.basis) && (!setup || sameMeasurementSetup(setup, result.measurement!));
  });
  return current.targets.some(t => t.reps.basis === result.reps!.basis &&
    (!t.measurement || sameMeasurementSetup(t.measurement, result.measurement!)));
}

// Presentation-only enrichment, called inside the existing authorized read-only transaction.
export async function readExecutionWithPrevious(tx: Prisma.TransactionClient, principal: ServerPrincipal, executionId: string, preview?: ExecutionRead) {
  const current = preview ?? await readExecution(tx, principal, executionId);
  if (!current) return null;
  const previous: NonNullable<ExecutionRead['previous']> = [];
  const firstSetLoads: NonNullable<ExecutionRead['firstSetLoads']> = [];
  const setOptions: NonNullable<ExecutionRead['setOptions']> = [];
  const optionPositions = effectiveOccurrence(current).positions;
  const optionsResolved = new Set(optionPositions.filter(p => optionPositions.filter(other => sameSetOptionsPosition(p, other)).length > 1).map(p => p.id));
  const planId = current.initial.planId;
  const wanted = optionPositions.filter(p => hasComparableExercise(p, planId));
  const ambiguous = new Set(optionPositions.filter(p => p.exercise.kind === 'authoredDescription' && optionsResolved.has(p.id)).map(p => p.id));
  const customSuggestionResolved = new Set<string>();
  if (!optionPositions.length || current.lifecycle === 'Discarded') return { ...current, previous, firstSetLoads, setOptions };
  const candidates = await tx.trainer2ExecutionFinish.findMany({ where: { accountId: principal.accountId, executionId: { not: executionId }, finishedAt: { lte: new Date(current.initial.startedAt) } }, orderBy: [{ finishedAt: 'desc' }, { executionId: 'asc' }], select: { executionId: true } });
  for (const candidate of candidates) {
    const source = await readExecution(tx, principal, candidate.executionId);
    if (source?.lifecycle !== 'Finished' || !source.finish) continue;
    if (current.initial.planId && source.initial.planId === current.initial.planId) {
      for (const position of optionPositions.filter(p => !optionsResolved.has(p.id))) {
        const matches = effectiveOccurrence(source).positions.filter(p => sameSetOptionsPosition(position, p));
        // Never let an older occurrence silently disambiguate a newer one.
        if (matches.length > 1) { optionsResolved.add(position.id); continue; }
        if (!matches.length) continue;
        const owned = executionPositions(source).find(p => p.displayPositionId === matches[0].id);
        const result = owned && source.results.filter(r => r.result && owned.targets.some(t => t.id === r.targetId) &&
          (position.exercise.kind !== 'authoredDescription' || ownsCustomResult(source, owned.id, r)))
          .sort((a, b) => b.recordedAt.localeCompare(a.recordedAt) || b.targetId.localeCompare(a.targetId))[0];
        if (result) {
          setOptions.push({ positionId: position.id, executionId: source.executionId, result });
          optionsResolved.add(position.id);
        }
      }
    }
    let loadEligible: boolean | undefined;
    for (const position of wanted.filter(p => !ambiguous.has(p.id))) {
      const decision = resolvePreviousPosition(position, effectiveOccurrence(source).positions, planId, source.initial.planId);
      if (decision.status === 'ambiguous') { ambiguous.add(position.id); continue; }
      if (decision.status === 'none') continue;
      const match = decision.position;
      const owned = executionPositions(source).find(p => p.displayPositionId === match.id);
      if (!owned) continue;
      const custom = position.exercise.kind === 'authoredDescription';
      const savedResult = (targetId: string) => source.results.find(r => r.targetId === targetId &&
        (!custom || ownsCustomResult(source, owned.id, r)));
      const remembered = custom ? setOptions.find(h => h.positionId === position.id)?.result.result : undefined;
      const setup = remembered?.measurement ?? remembered?.loggingOptions;
      // Weight suggestions need no performed reps and use working sets only.
      const target = position.targets[0];
      if (target && !customSuggestionResolved.has(position.id) && !firstSetLoads.some(h => h.positionId === position.id)) {
        const result = owned.targets.flatMap(t => {
          if (match.targets.find(s => s.id === t.displayTargetId)?.classification !== 'working') return [];
          const saved = savedResult(t.id);
          const m = saved?.result?.measurement;
          const basis = target.measurement ? target.reps.basis : remembered?.reps?.basis ?? target.reps.basis;
          return saved && m && 'value' in m &&
            (!custom || (!saved.result?.reps || saved.result.reps.basis === basis)) &&
            compatibleStartingLoad(m, target, position.exercise, setup) ? [saved] : [];
        })[0];
        if (result) {
          if (loadEligible === undefined) {
            const session = { deload: null as boolean | null };
            if (source.initial.revisionId) await markDeloads(tx, principal, [{ initial: source.initial, session }]);
            loadEligible = session.deload !== true;
          }
          // Keep the latest comparison, but keep searching for a normal working load.
          if (loadEligible) firstSetLoads.push({ positionId: position.id, executionId: source.executionId, result });
        }
        // If the most recent confirmed custom setup has no comparable working
        // mass, leave the field blank rather than reaching past a setup change.
        if (custom && remembered) customSuggestionResolved.add(position.id);
      }
      if (previous.some(h => h.positionId === position.id)) continue;
      const currentOwned = executionPositions(current).find(p => p.displayPositionId === position.id);
      const currentResults = current.results.flatMap(r => r.result && currentOwned?.targets.some(t => t.id === r.targetId) ? [r.result] : []);
      const results = owned.targets.flatMap(t => {
        const saved = savedResult(t.id);
        return saved?.result && (custom ? compatibleCustomHistory(position, saved.result, currentResults) : compatiblePrevious(position, match, saved.result, currentResults)) ? [saved] : [];
      });
      if (results.length) previous.push({ positionId: position.id, sourcePositionId: match.id, executionId: source.executionId,
        workoutName: source.initial.occurrence.name, finishedAt: source.finish.finishedAt, results });
    }
    if (optionPositions.every(p => optionsResolved.has(p.id) || !current.initial.planId) && wanted.every(p => ambiguous.has(p.id) || (previous.some(h => h.positionId === p.id) && (customSuggestionResolved.has(p.id) || firstSetLoads.some(h => h.positionId === p.id))))) break;
  }
  return { ...current, previous, firstSetLoads, setOptions };
}
