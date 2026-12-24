import { StudioIcon } from './StudioIcon';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { coachingEvidence, type CoachingEvidence } from '@/lib/trainer2-contracts/coaching';
import type { ExecutionRead } from '@/lib/trainer2-contracts/execution';
import { coachingGoal } from '@/lib/engine/trainer2/coaching';
import { loadLabel } from './pound-display';
import { type Rack, platePlan } from './plate-math';

export type WorkingGoal = ReturnType<typeof coachingGoal>;

export function WorkoutCoach({ execution, positionId, rack, increment, children, onGoal }: {
  onGoal?: (goal: WorkingGoal) => void;
  children?: (goal: WorkingGoal) => ReactNode; increment?: string; rack: Rack; execution: ExecutionRead; positionId: string }) {
  const [open, setOpen] = useState(false);
  const [attempt, retry] = useState(0);
  const [data, setData] = useState<CoachingEvidence | null>(null);
  const [failed, setFailed] = useState(false);
  const [step, setStep] = useState(increment ?? '');
  const { executionId } = execution;
  useEffect(() => {
    const controller = new AbortController();
    const url = '/api/trainer2/executions/' + executionId + '/history?view=coach&positionId=' + encodeURIComponent(positionId);
    fetch(url, { signal: controller.signal, cache: 'no-store' })
      .then(response => {
        if (!response.ok) throw new Error('Unavailable');
        return response.json();
      }).then(value => {
        const evidence = coachingEvidence.parse(value);
        if (evidence.executionId !== executionId || evidence.assignment.positionId !== positionId) throw new Error('Mismatch');
        if (!controller.signal.aborted) setData(evidence);
      }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [attempt, executionId, positionId]);

  const goal = useMemo(() => data && coachingGoal(execution, data, Number(step)), [data, execution, step]);
  const bar = goal?.load?.kind === 'externalLoad' && goal.load.convention === 'barbellTotal' && goal.load.unit === 'lb';
  const unbuildable = bar && goal.increment === 'applied' && goal.load && 'value' in goal.load &&
    !platePlan(Number(goal.load.value), rack)?.exact;
  const available = unbuildable ? null : goal;
  useEffect(() => { onGoal?.(available); }, [onGoal, available]);
  const unavailable = failed || (!!data && !goal);
  const title = unavailable ? 'Coach unavailable' : unbuildable ? 'Check plate setup' : goal?.title ?? 'Checking targets…';
  return <>
    <details data-coach className="mt-2 rounded-xl px-3" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary aria-label={'Coach · working sets · ' + title + (open ? ' · Hide' : ' · Why?')} className="flex min-h-11 cursor-pointer items-center justify-between gap-2 text-sm font-semibold">
      <span className="flex items-center gap-2"><StudioIcon name="spark" />{title}</span>
      <span className="shrink-0">{open ? 'Hide' : 'Why? ›'}</span>
    </summary>
    {open && <div className="pb-3 text-sm">
      {unavailable ? <p>Comparison unavailable. <button type="button" className="min-h-11 underline"
        onClick={() => { setFailed(false); setData(null); retry(n => n + 1); }}>Retry</button></p> : !goal ? <p>Checking prior workouts…</p> :
        <>
          <div aria-live="polite">
            {unbuildable ? <p>Check the plate guide. This increase does not fit the selected rack.</p> : <>

              {goal.load && <strong className="text-[#d4f67b]">{loadLabel(goal.load)}</strong>}
              <p className="mt-2 leading-relaxed">{goal.detail}</p>
              {goal.reps && <div className="my-3 flex flex-wrap gap-2" aria-label="Rep targets by set">
                {goal.reps.map((reps, i) => <span className="rounded-xl bg-white/10 px-3 py-2 text-center" key={i}>
                  <small className="block">Set {i + 1}</small><strong>{reps} reps</strong>
                </span>)}
              </div>}
            </>}
          </div>
          {goal.increment !== 'none' &&
            <label className="mt-2 block">Available increment
              <select className="ml-2 min-h-11 rounded-lg bg-white px-2 text-black" value={step} onChange={e => setStep(e.target.value)}>
                <option value="">Choose</option>
                {[0.5, 1, 1.25, 2, 2.5, 5, 10, 15, 20].map(n => <option key={n} value={n}>{n} lb</option>)}
              </select>
            </label>}
          <p className="mt-2 text-xs text-white/80">
            {data?.exposures.length ? (data.previousProgram ? 'Previous program · ' : 'Latest history · ') + new Date(data.exposures[0].finishedAt).toLocaleDateString() + '. ' : ''}
            Advice only. Your results and program stay unchanged.
          </p>
        </>}
    </div>}
    </details>
    {children?.(unbuildable ? null : goal)}
  </>;
}
