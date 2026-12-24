import type { ExecutionRead } from '@/lib/trainer2-contracts/execution';
import { executionPositions } from '@/lib/engine/trainer2/execution-targets';
import { effectiveOccurrence } from '@/lib/engine/trainer2/exercise-swap';
import { exerciseTitle } from './exercise-title';
import { trainingUrl } from './training-summary';
import { v6Shell } from './studio';
import styles from './TrainingOverview.module.css';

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
  const targets = positions.flatMap(p => p.targets);
  const logged = targets.flatMap(t => results.get(t.id) ?? []);
  const skipped = targets.filter(t => !results.get(t.id) && execution.skips?.some(s => s.targetId === t.id)).length;
  const extra = targets.length - execution.initial.positions.reduce((sum, p) => sum + p.targets.length, 0);
  const unrecorded = targets.length - logged.length - skipped;
  const changes = [
    skipped > 0 && skipped + ' skipped',
    unrecorded > 0 && unrecorded + ' unrecorded',
    extra > 0 && extra + ' added',
  ].filter(Boolean).join(' · ');
  const efforts = logged.flatMap(r => r.rirSource !== 'reported' || r.rir === null ? [] : [Number(r.rir)]);
  const duration = execution.finish && Math.round((Date.parse(execution.finish.finishedAt) - Date.parse(execution.initial.startedAt)) / 60000);
  const home = trainingUrl(execution.initial.planId);
  const repCounts = logged.flatMap(result => result.reps ? [result.reps.value] : []);
  return <section className={v6Shell ? styles.snapshot : 'my-4 rounded-2xl bg-[#18342c] p-5 text-white'} aria-label="Session review">
    {v6Shell ? <>
      <p>{execution.initial.stage.name} · Workout finished</p>
      <h2 tabIndex={-1} ref={focusReview}>{execution.initial.occurrence.name}</h2>
      <strong>{logged.length} of {targets.length} sets logged</strong>
    </> : <>
      <h3 className="text-xl font-semibold">Session review</h3>
      <p className="mt-3 text-3xl font-bold tracking-tight text-[#d4f67b]">{logged.length} {logged.length === 1 ? 'set' : 'sets'} logged</p>
    </>}
    {changes && <p>{changes}</p>}
    <p>{v6Shell && !repCounts.length ? 'Reps not recorded' : repCounts.reduce((sum, n) => sum + n, 0) + ' recorded reps'}
      {efforts.length > 0 && ' · ' + (efforts.reduce((sum, n) => sum + n, 0) / efforts.length).toFixed(1) + ' average RIR'}
      {duration != null && Number.isFinite(duration) && ' · ' + duration + ' min including breaks'}</p>
    {v6Shell && <nav aria-label="After workout">
      <a href={home}>Back to Today</a>
      <a href={home + '&view=progress'}>Progress</a>
      <a href={home + '&view=program'}>Program</a>
    </nav>}
    <p className="mt-1 text-sm">Working sets against the planned rep range, including corrections.</p>
    <ul className="divide-y divide-white/20">{rows.map(({ position, total, comparable, below, above }) =>
      <li key={position.id} className="py-3"><strong>{exerciseTitle(position.exercise)}</strong>
        <p>{[
          above > 0 && above + ' above range',
          below > 0 && below + ' below range',
          comparable > below + above && (comparable - below - above) + ' of ' + total + ' in range',
          total > comparable && (total - comparable) + ' without comparable reps',
        ].filter(Boolean).join(' · ')}</p>
      </li>)}</ul>
    <p className="text-sm text-[#d4f67b]">Review load and effort alongside reps before changing your next workout.</p>
  </section>;
}

function focusReview(heading: HTMLHeadingElement | null) {
  heading?.focus({ preventScroll: true });
  heading?.scrollIntoView?.({ block: 'start' });
}
