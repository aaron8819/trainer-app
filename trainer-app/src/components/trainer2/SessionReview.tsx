import type { ExecutionRead } from '@/lib/trainer2-contracts/execution';
import { executionPositions } from '@/lib/engine/trainer2/execution-targets';
import { effectiveOccurrence } from '@/lib/engine/trainer2/exercise-swap';
import { exerciseTitle } from './exercise-title';

export function SessionReview({ execution }: { execution: ExecutionRead }) {
  const positions = executionPositions(execution);
  const results = new Map(execution.results.map(row => [row.targetId, row.result]));
  const rows = effectiveOccurrence(execution).positions.map(position => {
    const owned = positions.find(p => p.displayPositionId === position.id);
    const working = position.targets.filter(target => target.classification === 'working');
    let comparable = 0, below = 0, above = 0;
    for (const target of working) {
      const id = owned?.targets.find(t => t.displayTargetId === target.id)?.id;
      const reps = id && results.get(id)?.reps;
      if (!reps || reps.basis !== target.reps.basis) continue;
      comparable++;
      if (reps.value < target.reps.min) below++;
      if (reps.value > target.reps.max) above++;
    }
    return { position, total: working.length, comparable, below, above };
  }).filter(row => row.total);
  if (!rows.length) return null;
  return <section className="my-4 rounded-2xl bg-[#18342c] p-5 text-white" aria-label="Session review">
    <h3 className="text-xl font-semibold">Session review</h3>
    <p className="mt-1 text-sm">Working sets against the planned rep range, including corrections.</p>
    <ul className="divide-y divide-white/20">{rows.map(({ position, total, comparable, below, above }) =>
      <li key={position.id} className="py-3"><strong>{exerciseTitle(position.exercise)}</strong>
        <p>{comparable - below - above} of {total} in range
          {below > 0 && ' · ' + below + ' below'}
          {above > 0 && ' · ' + above + ' above'}
          {total > comparable && ' · ' + (total - comparable) + ' without comparable reps'}</p>
      </li>)}</ul>
    <p className="text-sm text-[#d4f67b]">Review load and effort alongside reps before changing your next workout.</p>
  </section>;
}
