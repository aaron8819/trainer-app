'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { validateExecutionRead, type NextWorkoutRead } from '@/lib/trainer2-contracts/execution';
import { blockFindings, blockTimeline, summarizeSession, weekVolume, type BlockWeeks } from '@/lib/engine/trainer2/block-insights';
import { exerciseTitle } from './exercise-title';
import { consecutiveHardSessions } from './studio-preferences';
import { LocalDateTime } from './LocalDateTime';
import styles from './TrainingOverview.module.css';

type Props = { epoch?: number; groups: BlockWeeks; next: NextWorkoutRead; weekIndex: number };
type Summary = ReturnType<typeof summarizeSession>;

export function BlockInsights({ epoch, groups, next, weekIndex }: Props) {
  const [sessions, setSessions] = useState(new Map<string, Summary>());
  const [selected, select] = useState<number | null>(null);
  const [state, setState] = useState<'idle' | 'loading' | 'failed'>('idle');
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  const finished = next.occurrences.filter(row => row.status === 'Finished').reverse();
  const timeline = useMemo(() => blockTimeline(groups, sessions), [groups, sessions]);
  if (!finished.length) return <p>Finish a workout to compare logged sets with your program.</p>;

  // The same authenticated, verified read as the finished-workout page. No
  // requests on mount, no persistent cache, and at most two concurrent reads.
  async function load(refresh: boolean) {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setState('loading');
    const updated = refresh ? new Map<string, Summary>() : new Map(sessions);
    const page = finished.filter(row => !updated.has(row.occurrenceId)).slice(0, 20);
    try {
      for (let i = 0; i < page.length; i += 2) {
        await Promise.all(page.slice(i, i + 2).map(async row => {
          if (!row.executionId) throw new Error('Missing finished workout');
          const response = await fetch('/api/trainer2/executions/' + encodeURIComponent(row.executionId) + '?view=insights',
            { cache: 'no-store', signal: controller.signal });
          if (!response.ok) throw new Error('Workout unavailable');
          const execution = await validateExecutionRead(await response.json(), next.accountId, row.executionId);
          if (execution.lifecycle !== 'Finished' || execution.initial.planId !== next.planId ||
              execution.initial.revisionId !== next.revisionId || execution.initial.occurrence.id !== row.occurrenceId)
            throw new Error('Unexpected workout');
          updated.set(row.occurrenceId, summarizeSession(execution));
        }));
      }
      if (!controller.signal.aborted) { setSessions(updated); setState('idle'); }
    } catch {
      if (!controller.signal.aborted) { controller.abort(); setState('failed'); }
    } finally { request.current = null; }
  }

  const complete = sessions.size === finished.length;
  const index = selected ?? weekIndex;
  const volume = complete && groups[index] ? weekVolume(groups[index], sessions) : [];
  const findings = complete ? blockFindings(timeline) : [];
  return <section className="my-4 grid gap-3" aria-label="Training insights">
    <button type="button" disabled={state === 'loading'} onClick={() => void load(complete)}>
      {state === 'loading' ? 'Reading results…' : complete ? 'Refresh results' :
        sessions.size ? 'Load earlier workouts' : 'Compare logged sets'}
    </button>
    {state === 'failed' && <p role="alert">Results unavailable. Try again to load the latest corrections.</p>}
    {!complete && finished.length > 20 && <p>{sessions.size} of {finished.length} finished workouts loaded. Load all to compare.</p>}
    {complete && state === 'idle' && <>
      {epoch !== undefined && consecutiveHardSessions(next.accountId, epoch, timeline.map(day => day.executionId)) &&
        <p className="rounded-lg border p-3">Your last two workouts were rated hard on this device. Review recovery and effort before increasing work.</p>}
      <h3>Direct work</h3>
      <label>Training week
        <select className="ml-2 min-h-11 rounded-lg border px-2" value={index}
          onChange={e => select(Number(e.target.value))}>
          {groups.map((group, i) => <option key={i} value={i}>Week {i + 1}{group.deload ? ' · Deload' : ''}</option>)}
        </select>
      </label>
      <p className={styles.support}>Working sets with positive reps in finished workouts / planned sets. Each set counts once toward the first primary muscle. Swaps and added sets can exceed the plan.</p>
      {volume.map(([muscle, { logged, planned }]) =>
        <div className={styles.row} key={muscle}><strong>{muscle}</strong><span>{logged} / {planned}</span></div>)}
      {!volume.length && <p>No working sets this week.</p>}
      <History timeline={timeline} />
      <h3>Next block</h3>
      <p className={styles.support}>Latest comparable working weeks by workout, excluding deloads. Advice only. No changes to your program.</p>
      {!findings.length && <p>Compare two consecutive weeks with matching planned sets, recorded loads, reps and RIR.</p>}
      {findings.map(row => <details key={row.id} className="border-t pt-2">
        <summary className="cursor-pointer py-2 font-semibold">{exerciseTitle(row.exercise)} · {row.slot}</summary>
        <p>{row.advice}</p>
        <div className="flex flex-wrap gap-4">
          {[row.earlier, row.later].map((id, i) => <a key={id} className={styles.textLink}
            href={'/trainer2/dev/executions/' + encodeURIComponent(id)}>Week {row.week - 1 + i} results</a>)}
        </div>
      </details>)}
    </>}
  </section>;
}

function History({ timeline }: { timeline: ReturnType<typeof blockTimeline> }) {
  const [search, setSearch] = useState('');
  const term = search.trim().toLowerCase();
  const matches = timeline.flatMap(session => {
    const lifts = session.slot.toLowerCase().includes(term) ? session.lifts :
      session.lifts.filter(lift => lift.position.exercise.name.toLowerCase().includes(term));
    return lifts.length ? [{ ...session, lifts }] : [];
  });
  return <section aria-label="Finished workout timeline">
    <h3>Workout history</h3>
    <input type="search" aria-label="Search workouts and exercises" placeholder="Workout or exercise"
      className="my-3 min-h-11 w-full rounded-xl border px-3" value={search} onChange={e => setSearch(e.target.value)} />
    <p className={styles.support} role="status">{matches.length} matching workouts · newest first</p>
    {matches.map(session => <details key={session.id} className="border-b py-2">
      <summary className="cursor-pointer py-2">
        <strong>{session.slot} · Week {session.week}</strong><br />
        <LocalDateTime value={session.finishedAt} />
      </summary>
      {session.lifts.map(lift => <div className="my-3" key={lift.position.id}>
        <p><strong>{exerciseTitle(lift.position.exercise)}</strong> · {lift.logged} working sets logged</p>
        {lift.reps ? <figure className="my-2 rounded-xl bg-[#eaf1e2] p-3">
          <figcaption>Planned working reps at the same load</figcaption>
          {lift.reps.map((count, i) => <div key={i} className="mt-2 flex items-center gap-2">
            <span>W{session.week - 1 + i}</span>
            <span className="grow" aria-hidden="true"><span className="block h-2 rounded-full bg-[#285543]"
              style={{ width: (100 * count / Math.max(...lift.reps!)) + '%' }} /></span>
            <strong>{count} reps</strong>
          </div>)}
        </figure> : <p className={styles.support}>Not comparable · {lift.reason}</p>}
      </div>)}
      <a className={styles.textLink} href={'/trainer2/dev/executions/' + encodeURIComponent(session.executionId)}>Review all sets</a>
    </details>)}
  </section>;
}
