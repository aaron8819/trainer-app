import { executionPositions } from '@/lib/engine/trainer2/execution-targets';
import { effectiveOccurrence } from '@/lib/engine/trainer2/exercise-swap';
import { sameSetOptionsPosition } from '@/lib/engine/trainer2/logging-prefill';
import { usePreviousSession } from './OpeningReference';
import { loadLabel } from './pound-display';
import type { WorkoutIntent } from './training-summary';
import styles from './TrainingOverview.module.css';

export function PreviousSets({ position }: { position: WorkoutIntent['positions'][number] }) {
  const session = usePreviousSession();
  if (!session || !position.sourceKey) return null;
  const previous = effectiveOccurrence(session).positions.find(p => 'sourceKey' in p && p.sourceKey === position.sourceKey);
  if (!previous || !sameSetOptionsPosition(previous, position)) return null;
  const owned = executionPositions(session).find(p => p.displayPositionId === previous.id);
  if (!owned) return null;
  const rows = owned.targets.map(({ id }, index) => ({
    id, number: index + 1, result: session.results.find(row => row.targetId === id)?.result,
  })).filter(row => row.result);
  if (!rows.length) return null;

  return <table className={styles.previousSets}>
    <caption>Previous session · {new Date(session.finish!.finishedAt).toLocaleDateString()}</caption>
    <thead><tr><th>Set</th><th>Weight</th><th>Reps</th><th>RIR</th></tr></thead>
    <tbody>{rows.map(({ id, number, result }) => {
      const reps = result?.reps;
      return <tr key={id}>
        <th scope="row">{number}</th>
        <td>{result?.measurement ? loadLabel(result.measurement) : '—'}</td>
        <td>{reps ? <>{reps.value}{reps.basis === 'perSide' ? ' per side' : reps.basis === 'alternating' ? ' alternating' : ''}</> : '—'}</td>
        <td>{result?.rir ?? '—'}{result?.rir != null && result.rirSource !== 'reported' && ' (unconfirmed)'}</td>
      </tr>;
    })}</tbody>
  </table>;
}
