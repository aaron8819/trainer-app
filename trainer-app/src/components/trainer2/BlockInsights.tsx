'use client';

import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { validateExecutionRead, type NextWorkoutRead } from '@/lib/trainer2-contracts/execution';
import { blockFindings, blockTimeline, summarizeSession, weekVolume, type BlockWeeks } from '@/lib/engine/trainer2/block-insights';
import { exerciseTitle } from './exercise-title';
import { consecutiveHardSessions } from './studio-preferences';
import { fetchWithRecovery } from './request-recovery';
import { LocalDateTime } from './LocalDateTime';
import { v6Shell } from './studio';
import { compatibleCatalogResult, compatibleLoggingLoad, sameLoggingExercise } from '@/lib/engine/trainer2/logging-prefill';
import { displayPounds } from './pound-display';
import styles from './TrainingOverview.module.css';

type Props = { report?: boolean; epoch?: number; groups: BlockWeeks; next: NextWorkoutRead; weekIndex: number; initialWeek?: number };
type Summary = ReturnType<typeof summarizeSession>;

export function BlockInsights({ report, epoch, groups, next, weekIndex, initialWeek }: Props) {
  const [sessions, setSessions] = useState(new Map<string, Summary>());
  const [selected, select] = useState<number | null>(initialWeek ?? null);
  const [state, setState] = useState<'idle' | 'loading' | 'failed'>('idle');
  const request = useRef<AbortController | null>(null);

  const finished = next.occurrences.filter(row => row.status === 'Finished').reverse();
  const timeline = useMemo(() => blockTimeline(groups, sessions), [groups, sessions]);
  const loadReport = useEffectEvent(() => { if (finished.length) void load(false); });
  useEffect(() => {
    if (report) loadReport();
    return () => {
      request.current?.abort();
      request.current = null;
    };
  }, [report]);
  if (!finished.length) return <p className={styles.card}>Finish a workout to compare logged sets with your program.</p>;

  // The same authenticated, verified read as the finished-workout page. No
  // background loading on Today, no persistent cache, at most two concurrent reads.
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
          const response = await fetchWithRecovery('/api/trainer2/executions/' + encodeURIComponent(row.executionId) + '?view=insights',
            { cache: 'no-store', signal: controller.signal }, () => !controller.signal.aborted);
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
    } finally { if (request.current === controller) request.current = null; }
  }

  const complete = sessions.size === finished.length;
  const index = selected ?? weekIndex;
  const volume = complete && groups[index] ? weekVolume(groups[index], sessions) : [];
  const findings = complete ? blockFindings(timeline) : [];
  const recap = v6Shell && report;
  const visible = recap && selected !== null ? timeline.filter(day => day.week === selected + 1) : timeline;
  return <section className={report ? styles.report : 'my-4 grid gap-3'} aria-label="Training insights">
    {report && complete && state === 'idle' && <ProgressReview timeline={timeline} visible={visible}>
      {recap && <label>Review period
        <select value={selected ?? ''} onChange={e => select(e.target.value === '' ? null : Number(e.target.value))}>
          <option value="">Whole block</option>
          {groups.map((group, i) => <option key={i} value={i}>Week {i + 1}{group.deload ? ' · Deload' : ''}</option>)}
        </select>
      </label>}
    </ProgressReview>}
    <button type="button" disabled={state === 'loading'} onClick={() => void load(complete)}>
      {state === 'loading' ? 'Reading results…' : state === 'failed' ? 'Retry results' : complete ? 'Refresh results' :
        sessions.size ? 'Load earlier workouts' : 'Compare logged sets'}
    </button>
    {state === 'failed' && <p role="alert">Couldn’t load the latest results. Retry to check for corrections.</p>}
    {!complete && finished.length > 20 && <p>{sessions.size} of {finished.length} finished workouts loaded. Load all to compare.</p>}
    {complete && state === 'idle' && <>
      {epoch !== undefined && consecutiveHardSessions(next.accountId, epoch, timeline.map(day => day.executionId)) &&
        <p className="rounded-lg border p-3">Your last two workouts were rated hard on this device. Review recovery and effort before increasing work.</p>}
      <section className={report ? styles.reportCard : 'grid gap-3'}>
      <h3>Direct work</h3>
      {recap ? <p>Week {index + 1}</p> : <label>Training week
        <select className="ml-2 min-h-11 rounded-lg border px-2" value={index}
          onChange={e => select(Number(e.target.value))}>
          {groups.map((group, i) => <option key={i} value={i}>Week {i + 1}{group.deload ? ' · Deload' : ''}</option>)}
        </select>
      </label>}
      <p className={styles.support}>Working sets with positive reps in finished workouts / planned sets. Each set counts once toward the first primary muscle. Swaps and added sets can exceed the plan.</p>
      {volume.map(([muscle, { logged, planned }]) =>
        <div className={styles.row} key={muscle}><strong>{muscle}</strong><span>{logged} / {planned}</span></div>)}
      {!volume.length && <p>No working sets this week.</p>}
      </section>
      {report && <ExerciseTrend timeline={timeline} />}
      <History timeline={visible} />
      <section className={report ? styles.reportCard : 'grid gap-3'}>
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
      </section>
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
        {lift.reps ? <figure className="my-2 rounded-xl bg-[var(--pilot-soft,#eaf1e2)] p-3">
          <figcaption>Planned working reps at the same load</figcaption>
          {lift.reps.map((count, i) => <div key={i} className="mt-2 flex items-center gap-2">
            <span>W{session.week - 1 + i}</span>
            <span className="grow" aria-hidden="true"><span className="block h-2 rounded-full bg-[light-dark(#285543,#d4f67b)]"
              style={{ width: (100 * count / Math.max(...lift.reps!)) + '%' }} /></span>
            <strong>{count} reps</strong>
          </div>)}
        </figure> : <p className={styles.support}>Not comparable · {lift.reason}</p>}
      </div>)}
      <a className={styles.textLink} href={'/trainer2/dev/executions/' + encodeURIComponent(session.executionId)}>Review all sets</a>
    </details>)}
  </section>;
}

type Timeline = ReturnType<typeof blockTimeline>;
const signals = ['Progress', 'Review', 'On plan', 'Baseline'] as const;

function ProgressReview({ timeline, visible, children }: { timeline: Timeline; visible: Timeline; children: React.ReactNode }) {
  const [choice, choose] = useState<number | null>(null);
  const seen = new Set<string>();
  const rows = visible.flatMap(day => {
    const key = day.slotKey ?? day.id;
    if (day.deload || seen.has(key)) return [];
    seen.add(key);
    return day.lifts.filter(lift => lift.logged).map(lift => {
      const delta = lift.reps && lift.reps[1] - lift.reps[0];
      const signal = delta === null ? 3 : delta > 0 ? 0 : delta < 0 ? 1 : 2;
      return { day, lift, signal };
    });
  });
  const counts = signals.map((_, i) => rows.filter(row => row.signal === i).length);
  const selected = choice !== null && counts[choice] ? choice : counts.findIndex(Boolean);
  const reasons = new Map<string, number>();
  for (const { signal, lift } of rows) {
    if (signal === 3) reasons.set(lift.reason, (reasons.get(lift.reason) ?? 0) + 1);
  }
  return <section className={styles.reportCard}>
    <p className={styles.eyebrow}>Block review · {rows.length} {rows.length === 1 ? 'exercise' : 'exercises'} by workout</p>
    <h2>What changed?</h2>
    {children}
    {rows.length > counts[3] && <p className="my-2 text-base">
      {counts[0]} improved, {counts[2]} held steady and {counts[1]} lost reps at the same load.
      {' Comparisons use planned sets in consecutive working weeks.'}
    </p>}
    {counts[3] > 0 && <p className={styles.support}>
      {counts[3]} {counts[3] === 1 ? 'baseline' : 'baselines'} · {Array.from(reasons, ([reason, n]) => reason + ' (' + n + ')').join(' · ')}.
      {' '}A new baseline does not mean you stalled.
    </p>}
    <div className={styles.signals}>{signals.map((label, i) =>
      <button key={label} disabled={!counts[i]} aria-pressed={selected === i} onClick={() => choose(i)}>
        <b>{counts[i]}</b>{label}
      </button>)}</div>
    {counts[1] > 0 && (selected === 1 ?
      <p>Review effort and rest before changing your next workout.</p> :
      <button type="button" className={styles.textLink} onClick={() => choose(1)}>Review fewer reps ({counts[1]})</button>)}
    {!rows.length && <p>{visible.length && visible.every(day => day.deload)
      ? 'Deload sessions appear in history and charts, outside working-week comparisons.'
      : 'No working sets to compare yet.'}</p>}
    {rows.filter(row => row.signal === selected).map(({ day, lift }) =>
      <details key={day.id + lift.position.id}>
        <summary><small>{day.slot} · W{day.week}</small><strong>{exerciseTitle(lift.position.exercise)}</strong>
          <span>{lift.reps ? lift.reps[0] + ' → ' + lift.reps[1] + ' reps' : lift.reason}</span></summary>
        {lift.advice && <p>{lift.advice}</p>}
        {v6Shell && <LiftChart timeline={timeline} day={day} lift={lift} />}
        {(!v6Shell || !day.slotKey || !lift.position.sourceKey || lift.position.exercise.kind !== 'catalogSnapshot') &&
          <a className={styles.textLink} href={'/trainer2/dev/executions/' + encodeURIComponent(day.executionId)}>Open {day.slot} · Week {day.week} →</a>}
      </details>)}
  </section>;
}

function LiftChart({ timeline, day, lift }: {
  timeline: Timeline; day: Timeline[number]; lift: Timeline[number]['lifts'][number];
}) {
  const [metric, setMetric] = useState('Reps');
  const [selectedId, select] = useState(day.id);
  const { sourceKey, exercise } = lift.position;
  if (!sourceKey || !day.slotKey || exercise.kind !== 'catalogSnapshot') return null;
  const points = timeline.slice().reverse().flatMap(session => {
    if (session.slotKey !== day.slotKey) return [];
    const match = session.lifts.find(row => row.position.sourceKey === sourceKey && sameLoggingExercise(row.position.exercise, exercise));
    if (!match?.logged) return [];
    const sets = match.sets.filter(({ result }) => result?.reps?.value && result.reps.basis === exercise.repBasis && compatibleCatalogResult(result, exercise));
    const values = sets.flatMap(({ result, target }) => {
      if (!result?.reps) return [];
      if (metric === 'Reps') return [result.reps.value];
      if (metric === 'Effort') return result.rirSource !== 'reported' || result.rir === null ? [] : [Number(result.rir)];
      const m = result.measurement;
      return m && 'value' in m && compatibleLoggingLoad(m, target, exercise) ? [Number(displayPounds(m.value, m.unit))] : [];
    });
    const sum = values.reduce((total, value) => total + value, 0);
    const value = !values.length ? null : metric === 'Top load' ? Math.max(...values) :
      metric === 'Effort' ? Math.round(10 * sum / values.length) / 10 : sum;
    return [{ session, value, count: values.length }];
  });
  const current = points.find(p => p.session.id === selectedId);
  if (!current) return null;
  const max = Math.max(1, ...points.map(p => p.value ?? 0));
  const unit = metric === 'Reps' ? 'reps' : metric === 'Effort' ? 'average RIR' : exercise.loadKind === 'assistance' ? 'lb assistance' : 'lb';
  return <div className={styles.liftChart}>
    <div className={styles.switcher}>{['Reps', 'Top load', 'Effort'].map(label =>
      <button type="button" key={label} aria-pressed={label === metric} onClick={() => setMetric(label)}>{label}</button>)}</div>
    <div className={styles.chart}>{points.map(({ session, value }) =>
      <button type="button" key={session.id} aria-pressed={session.id === selectedId} onClick={() => select(session.id)}>
        {value ?? '—'}<i aria-hidden="true" style={{ height: (value ?? 0) / max * 64 }} />
        W{session.week}{session.deload && ' · Deload'}
      </button>)}</div>
    <p aria-live="polite">Week {current.session.week} · {current.value === null ? 'No recorded value' :
      current.value + ' ' + unit + ' · ' + current.count + (current.count === 1 ? ' working set' : ' working sets')}</p>
    <p>Includes added work. Compare set counts and loads before interpreting totals.</p>
    <a className={styles.textLink} href={'/trainer2/dev/executions/' + encodeURIComponent(current.session.executionId)}>View workout · Week {current.session.week}</a>
  </div>;
}

function ExerciseTrend({ timeline }: { timeline: Timeline }) {
  const [picked, pick] = useState('');
  const [effort, toggle] = useState(false);
  const lifts = timeline.slice().reverse().flatMap(day => day.lifts.flatMap(lift => {
    const ex = lift.position.exercise;
    if (!lift.logged || ex.kind !== 'catalogSnapshot') return [];
    const key = JSON.stringify([ex.catalogId, ex.catalogVersion, ex.variation, ex.convention, ex.repBasis, ex.equipmentSetup]);
    return [{ day, lift, key, label: exerciseTitle(ex) }];
  }));
  const options = new Map(lifts.map(item => [item.key, item.label]));
  if (!options.size) return null;
  const current = picked || lifts[0].key;
  const points = timeline.slice().reverse().flatMap(day => {
    const results = lifts.filter(item => item.key === current && item.day === day)
      .flatMap(item => item.lift.sets.flatMap(set => set.result?.reps?.value ? [set.result] : []));
    const values = results.flatMap(result => effort ? result.rirSource !== 'reported' || result.rir === null ? [] : [Number(result.rir)] : [result.reps!.value]);
    if (!values.length) return [];
    const sum = values.reduce((total, n) => total + n, 0);
    return [{ day, value: effort ? Math.round(10 * sum / values.length) / 10 : sum }];
  });
  const max = Math.max(1, ...points.map(p => p.value));
  return <section className={styles.reportCard}>
    <h2>{effort ? 'Average RIR' : 'Reps'} by session</h2>
    <select aria-label="Exercise" value={current} onChange={event => pick(event.target.value)}>
      {[...options].map(([key, label]) => <option key={key} value={key}>{label}</option>)}
    </select>
    <div className={styles.switcher}>{['Reps', 'Effort'].map((label, i) =>
      <button key={label} aria-pressed={effort === !!i} onClick={() => toggle(!!i)}>{label}</button>)}</div>
    <p>{effort ? 'Average recorded reps in reserve. Lower values mean more effort.' : 'Working reps, including added sets. Loads can vary.'}</p>
    <div className={styles.chart}>{points.map(({ day, value }) =>
      <a key={day.id} href={'/trainer2/dev/executions/' + encodeURIComponent(day.executionId)} aria-label={day.slot + ' week ' + day.week + ' · ' + value + (effort ? ' RIR' : ' reps')}>
        <strong>{value}</strong><i style={{ height: Math.max(3, value / max * 130) }} />W{day.week}
      </a>)}
      {!points.length && <p>No recorded RIR for this exercise.</p>}
    </div>
  </section>;
}
