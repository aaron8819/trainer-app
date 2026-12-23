'use client';

import { StudioIcon } from './StudioIcon';
import { PersonalBackup } from './PersonalBackup';
import { BlockInsights } from './BlockInsights';
import { SessionBudget } from './SessionBudget';
import { studioEnabled, v6Shell } from './studio';
import { previewRest } from './studio-preferences';
import { fitSession } from '@/lib/engine/trainer2/session-fit';
import { WorkoutPreviewExercises } from './WorkoutPreviewExercises';
import { WorkoutWarmup } from './WorkoutWarmup';
import { exerciseTitle } from './exercise-title';
import { EquipmentResistance } from './EquipmentSetup';
import { useState, type ReactNode } from 'react';
import type { DraftDocument } from '@/lib/trainer2-contracts/draft';
import type { NextWorkoutRead } from '@/lib/trainer2-contracts/execution';
import { orderedWorkoutGroups } from '@/lib/engine/trainer2/ordered-workouts';
import { effortSummary, trainingUrl, targetGroups, type WorkoutIntent } from './training-summary';
import styles from './TrainingOverview.module.css';
import Link from 'next/link';

export function PlannedWorkout({ workout, design = false, hideLoad = false, program = false }: { workout: WorkoutIntent; design?: boolean; hideLoad?: boolean; program?: boolean }) {
  if (program) return <section aria-label="Planned workout">
    <h3 className="sr-only">Planned workout</h3>
    <WorkoutWarmup text={workout.warmup} />
    <ul className={styles.programExercises}>{workout.positions.map(p => <li key={p.id}>
      <details>
        <summary>
          <span className={styles.programExerciseHeading}>
            <span><h4>{exerciseTitle(p.exercise)}</h4>
              {targetGroups(p.targets.map(t => ({ ...t, measurement: null }))).map(g =>
                <span className={styles.programPrescription} key={g.first}>
                  {g.count} × {g.label}
                </span>)}
            </span>
            <svg aria-hidden="true" className={styles.chevron} viewBox="0 0 24 24"
              fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d="m9 5 7 7-7 7" />
            </svg>
          </span>
          <span className={styles.programExerciseFooter}>
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none"
              stroke="currentColor" strokeWidth="1.6">
              <path d="M14 3H5v18h14V8z M14 3v5h5 M8 12h8 M8 16h8" />
            </svg>
            Exercise details
          </span>
        </summary>
        <p className={styles.programExerciseInformation}>
          {p.role}{p.exercise.variation ? ` · ${p.exercise.variation}` : ''}
        </p>
      </details>
    </li>)}</ul>
  </section>;
  if (design && hideLoad) return <WorkoutPreviewExercises key={workout.id} workout={workout} />;
  const prescriptions = (p: WorkoutIntent['positions'][number]) => targetGroups(
    hideLoad ? p.targets.map(t => ({ ...t, measurement: null })) : p.targets,
  );
  if (!design) return <section aria-label="Planned workout" className="space-y-3"><h3 className="text-lg font-semibold">Planned workout</h3>
    <WorkoutWarmup text={workout.warmup} />
    <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white px-3 sm:px-4">{workout.positions.map(p => <li key={p.id} className="py-3">
      <div className="flex flex-wrap justify-between gap-1"><h4 className="min-w-0 break-words font-semibold">{exerciseTitle(p.exercise)}</h4><span className="text-xs text-slate-500">{p.role}</span></div>
      {!hideLoad && <EquipmentResistance exercise={p.exercise} />}{prescriptions(p).map(g => <p key={g.first} className="mt-1 break-words text-sm text-slate-600">{g.count} × {g.label}</p>)}
      {p.exercise.variation && <details className="mt-1"><summary className="min-h-11 cursor-pointer py-3 text-sm">Exercise details</summary><p className="break-words text-sm">{p.exercise.variation}</p></details>}
    </li>)}</ul></section>;
  return <section aria-label="Planned workout"><h3 className="sr-only">Planned workout</h3>
    <WorkoutWarmup text={workout.warmup} />
    <ul className={styles.prescriptions}>{workout.positions.map(p => <li key={p.id}>
      <h4>{exerciseTitle(p.exercise)}</h4>
      {!hideLoad && <EquipmentResistance exercise={p.exercise} />}{prescriptions(p).map(g => <p key={g.first}>{g.count} × {g.label}</p>)}
      {!hideLoad && p.targets.some(t => !t.measurement) && <p>Load unspecified · confirm when logging</p>}
      {!hideLoad && p.targets.some(t => t.measurement?.kind === 'assistance') && <p>Assistance · more weight means easier</p>}
      <details><summary>Exercise details</summary><p>{p.role}{p.exercise.variation ? ` · ${p.exercise.variation}` : ''}</p></details>
    </li>)}</ul></section>;
}

export function TrainingOverview({ studioView, epoch, document, next, program = false, selectedId, onSelect, locked = false, preview, advancement }: {
  studioView?: 'train' | 'progress'; epoch?: number; document: DraftDocument; next: NextWorkoutRead; program?: boolean; selectedId?: string; onSelect?: (id: string) => void; locked?: boolean;
  preview?: ReactNode; advancement?: ReactNode;
}) {
  const groups = orderedWorkoutGroups(document);
  const current = next.execution?.initial.planId === next.planId ? next.execution.initial.occurrence : next.occurrence;
  const currentIndex = next.week?.index ?? (current ? groups.findIndex(g => g.workouts.some(w => w.occurrence.id === current.id)) : groups.length - 1);
  const [browsedWeek, setBrowsedWeek] = useState<number | null>(null);
  const [minutes, setMinutes] = useState<number | null>(null);
  const weekIndex = program ? Math.min(browsedWeek ?? currentIndex, groups.length - 1) : currentIndex;
  const group = groups[weekIndex];
  const rows = group?.workouts.map(w => next.occurrences.find(r => r.occurrenceId === w.occurrence.id)) ?? [];
  const finished = rows.filter(r => r?.status === 'Finished').length;
  const skipped = rows.filter(r => r?.status === 'Skipped').length;
  const count = group?.workouts.length ?? 0;
  const status = (o: WorkoutIntent) => o.id === next.execution?.initial.occurrence.id ? 'In progress' :
    next.occurrences.find(r => r.occurrenceId === o.id)?.status === 'Finished' ? 'Finished' :
    next.occurrences.find(r => r.occurrenceId === o.id)?.status === 'Skipped' ? 'Skipped' : 'Pending';
  const focus = current?.id === selectedId ? current :
    group?.workouts.find(w => w.occurrence.id === selectedId)?.occurrence ?? current;
  const today = studioEnabled && !program;
  const progressPage = today && studioView === 'progress';
  const roadmap = program && v6Shell;
  const completed = next.lifecycle === 'Completed';
  const live = weekIndex === currentIndex && !completed;
  const progressUrl = trainingUrl(next.planId) + '&view=progress';
  if (progressPage) return <div className={styles.screen} data-studio>
    <header className={styles.pilotTitle}><p className={styles.eyebrow}>{v6Shell ? document.name : 'Training history'}</p><h1>Progress</h1></header>
    {v6Shell && <div className={styles.blockSummary}>
      <strong>{next.occurrences.filter(o => o.status === 'Finished').length} of {next.occurrences.length} workouts finished</strong>
      <span>{next.occurrences.filter(o => o.status === 'Skipped').length} skipped</span>
      <Link href={trainingUrl(next.planId) + '&view=program'}>View program ›</Link>
    </div>}
    <BlockInsights report epoch={epoch} groups={groups} next={next} weekIndex={weekIndex}
      initialWeek={v6Shell && browsedWeek !== null ? Math.min(browsedWeek, currentIndex) : undefined}
      key={[next.accountId, next.planId, next.revisionId, next.acceptedSequence].join(':')} />
    {!next.occurrences.some(row => row.status === 'Finished') && <Link className={styles.textLink} href={trainingUrl(next.planId)}>Back to Today</Link>}
    {epoch !== undefined && <PersonalBackup account={next.accountId} epoch={epoch} />}
    <Link className={styles.textLink} href="/trainer2?view=program">Review previous programs</Link>
  </div>;
  const train = today && studioView === 'train';
  const daily = today && v6Shell;
  const lineup = daily && train;
  const budget = today && focus && status(focus) === 'Pending' &&
    <SessionBudget key={focus.id} workout={previewRest(focus, next.accountId, epoch)} limit={daily ? { minutes: minutes ?? 45, setMinutes } : undefined} />;
  const previewPanel = <section key="preview" className={today ? styles.session : styles.card + ' ' + styles.preview}
    aria-label="Workout preview" id={today ? 'studio-session' : undefined} tabIndex={today ? -1 : undefined}>
    {preview}
    {daily && budget}
  </section>;
  const inlinePreview = lineup && group?.workouts.some(w => w.occurrence.id === selectedId);
  const workoutChoices = <>
    <div id={today ? 'studio-week' : undefined} className={styles.sectionHead}>
      <h2>{train ? 'Choose a workout' : 'This week'}</h2>
      <span>{today ? finished + ' / ' + count + ' complete' : 'Choose a workout'}</span>
    </div>
    <div className={styles.choices}>{group?.workouts.flatMap(({ occurrence: o }, i) => {
      const duration = lineup && status(o) === 'Pending' && o.positions.some(p => p.targets.length)
        ? fitSession(previewRest(o, next.accountId, epoch), { minutes: minutes ?? 45 }).full : null;
      const choice = <article key={o.id} data-occurrence-id={o.id}>
        <button type="button" className={`${styles.choice} ${selectedId === o.id ? styles.active : ''}`} aria-pressed={selectedId === o.id}
          aria-describedby={duration !== null ? 'duration-' + o.id : undefined}
          aria-label={`Select ${o.name}, workout ${i + 1}, ${status(o)}`} disabled={locked} onClick={event => {
            onSelect?.(o.id);
            if (lineup) {
              const button = event.currentTarget;
              requestAnimationFrame(() => button.scrollIntoView?.({ block: 'nearest' }));
            }
            if (today && !lineup && window.matchMedia?.('(max-width: 799px)').matches) {
              const panel = event.currentTarget.ownerDocument.getElementById('studio-session');
              panel?.focus({ preventScroll: true });
              panel?.scrollIntoView?.({ block: 'start' });
            }
          }}>
          <span className={styles.number} aria-hidden="true">{status(o) === 'Finished' ? '✓' : status(o) === 'Skipped' ? '—' : String(i + 1).padStart(2, '0')}</span>
          <span className={styles.grow}><strong>{o.name}</strong><span className={styles.status}>{status(o)}{!train && <> · {o.positions.length} exercises · {o.positions.reduce((n, p) => n + p.targets.length, 0)} sets</>}</span></span>
          {duration !== null && <span id={'duration-' + o.id} className={styles.duration}>~{duration} min
            {minutes !== null && <small>{duration <= minutes ? 'Fits' : (duration - minutes) + ' min over'}</small>}
          </span>}
          {!train && <span aria-hidden="true">{selectedId === o.id ? '↗' : '›'}</span>}
        </button>
        {lineup && selectedId === o.id && <p className={styles.lifts}>
          {o.positions.slice(0, 2).map(p => exerciseTitle(p.exercise)).join(' · ')}
        </p>}
      </article>;
      return inlinePreview && selectedId === o.id ? [choice, previewPanel] : [choice];
    })}</div>
    {next.execution && <p className={styles.note}>An open workout is waiting. Resume it, or preview another workout.</p>}
  </>;
  return <div className={styles.screen} data-studio={studioEnabled || undefined} data-daily={daily || undefined} data-roadmap={roadmap || undefined}>
    {today ? <header className={styles.intro}>
      <h1>{lineup ? 'Train' : train ? 'Workout preview' : next.lifecycle === 'Completed' ? 'Program complete' : 'Today'}
        {next.lifecycle !== 'Completed' && <span className="sr-only"> · {focus?.name ?? 'Week review'}</span>}</h1>
      <Link aria-label="View Program" href={trainingUrl(next.planId) + '&view=program'}>Week {currentIndex + 1} of {groups.length} <StudioIcon name="right" /></Link>
    </header> : roadmap ? <header className={styles.intro}>
      <h1>Program</h1>
      <Link href={progressUrl} prefetch={false}>{completed ? 'View recap' : 'Progress'} <StudioIcon name="right" /></Link>
    </header> : <header className={`${styles.title} ${program ? styles.programTitle : styles.trainingTitle}`}><p className={styles.eyebrow}>{program ? studioEnabled ? 'Training block' : 'Program' : 'Your training'}</p>
      <h1>{program ? document.name : next.lifecycle === 'Completed' ? 'Program complete' : 'Training'}</h1>
      {!studioEnabled && <p className={styles.subtitle}>{program ? 'Your saved prescriptions, week by week.' : document.name}</p>}
      <Link className={studioEnabled ? styles.returnLink : styles.textLink} href={program ? trainingUrl(next.planId) : `${trainingUrl(next.planId)}&view=program`}>{program ? 'Back to training' : 'View Program'}</Link>
      {!studioEnabled && <Link className={`${styles.textLink} ${styles.historyLink}`} href="/trainer2?view=program">Program history</Link>}
    </header>}
    {lineup && count > finished + skipped && <label className={styles.timeLimit}>Time available
      <select value={minutes ?? ''} onChange={event => setMinutes(event.target.value ? Number(event.target.value) : null)}>
        <option value="">No limit</option>
        {Array.from({ length: 22 }, (_, i) => 15 + i * 5).map(m => <option key={m} value={m}>{m} min</option>)}
      </select>
    </label>}
    {train && <section className={lineup ? styles.lineup : styles.trainPicker}>{workoutChoices}</section>}
    <div className={program ? styles.program : styles.layout}>
      {today && !inlinePreview && previewPanel}
      <section className={styles.stack}>
        <section className={`${styles.card} ${styles.hero} ${program ? styles.programHero : ''}`} aria-label="Week progress">
          {roadmap ? <div className={styles.weekOverview}>
            <p>{document.name}</p>
            <span>{completed ? 'Program complete' : live ? next.week?.ready ? 'Week complete' : 'Current week' : weekIndex < currentIndex ? 'Past week' : 'Preview'}</span>
            <h2>Week {weekIndex + 1} of {groups.length}{group?.deload && ' · Deload'}</h2>
            <p>{finished} finished · {skipped} skipped · {count - finished - skipped} remaining</p>
            <progress aria-label="Workouts finished this week" value={finished} max={count || 1} />
            {!completed && !live && <button type="button" onClick={() => setBrowsedWeek(null)}>Back to Week {currentIndex + 1}</button>}
            {live && next.execution && <a href={'/trainer2/dev/executions/' + next.execution.executionId}>Resume {next.execution.initial.occurrence.name}</a>}
            {live && !next.execution && next.occurrence && <Link href={trainingUrl(next.planId) + '&view=train'}>View lineup</Link>}
            {completed && <Link href={progressUrl}>Review finished workouts</Link>}
          </div> : program && studioEnabled ? <div>
            <h2>{groups.length} {groups.length === 1 ? 'week' : 'weeks'} of training</h2>
            <p className={styles.support}>{next.occurrences.filter(o => o.status === 'Finished').length} of {next.occurrences.length} complete</p>
          </div> : <div className={styles.row}><div><p className={styles.eyebrow}>{group?.deload ? 'Deload' : today ? 'This week' : group?.stage.name ?? 'Training week'}</p>
            <h2>{program ? 'One clear plan.' : `Week ${currentIndex + 1} of ${groups.length}`}</h2></div>
            {program && <span className={styles.tag}>Saved · {next.lifecycle} · read-only</span>}
          </div>}
          {program ? <>
            <nav aria-label="Program weeks" className={styles.weeks}>{groups.map((g, i) => <button key={`${g.stage.id}:${i}`} type="button"
              aria-label={`Week ${i + 1}${g.deload ? ' Deload' : ''}`} aria-current={i === weekIndex ? 'page' : undefined} aria-pressed={i === weekIndex} className={i === weekIndex ? styles.selected : ''}
              onClick={() => setBrowsedWeek(roadmap && i === currentIndex ? null : i)}>{studioEnabled ? <><strong>Week {i + 1}{g.deload && ' · Deload'}</strong>
                <span>{effortSummary({ ...g.workouts[0].occurrence, positions: g.workouts.flatMap(w => w.occurrence.positions) }).replace('Target ', '')}</span>
                <small>{g.workouts.filter(w => status(w.occurrence) === 'Finished').length}/{g.workouts.length} done</small></> : <>W{i + 1}<small>{g.deload ? 'Deload' : effortSummary({ ...g.workouts[0].occurrence, positions: g.workouts.flatMap(w => w.occurrence.positions) }).replace('Target ', '')}</small></>}</button>)}</nav>
            {roadmap && <div hidden={!live && !completed}>{advancement}</div>}
            {studioEnabled && <p className={styles.support}>Saved · {next.lifecycle} · read-only</p>}
            <p className={styles.support}>Browsing Week {weekIndex + 1} · {weekIndex === currentIndex ? 'Current training week' : weekIndex < currentIndex ? 'Past week' : 'Planned week'}. Browsing does not advance training.</p>
          </> : <>
            <div role="progressbar" aria-label="Resolved workout progress" aria-valuemin={0} aria-valuemax={count} aria-valuenow={finished + skipped} className={styles.progress}><span style={{ width: `${count ? (finished + skipped) / count * 100 : 0}%` }} /></div>
            <p className={styles.support}>{finished} finished · {skipped} skipped · {count - finished - skipped} remaining</p>
            <p className={styles.support}>{studioEnabled && focus ? <>{effortSummary(focus)} · reps in reserve</> : <>{effortSummary(current ?? group?.workouts[0]?.occurrence)} · reps in reserve</>}</p>
            {next.lifecycle === 'Completed' && <p>Your results and saved program remain available for review.</p>}
            {next.execution && (!daily || locked || !focus || status(focus) === 'Finished') &&
              <a className={styles.primary} href={`/trainer2/dev/executions/${next.execution.executionId}`}>Resume {next.execution.initial.occurrence.name}</a>}
            {advancement}
          </>}
        </section>
        {!daily && budget}
        {studioEnabled && !program && studioView !== 'train' && <details key={studioView} className={styles.card}>
          <summary className="cursor-pointer py-2 font-semibold">Block progress</summary>
          <p className={styles.support}>Finished workouts by week. Skips are counted separately.</p>
          {groups.map((week, i) => {
            const results = week.workouts.map(w => status(w.occurrence));
            const done = results.filter(s => s === 'Finished').length;
            const missed = results.filter(s => s === 'Skipped').length;
            return <div key={i} className="my-3">
              <div className={styles.row}><strong>Week {i + 1}{week.deload ? ' · Deload' : ''}</strong>
                <span>{done}/{results.length} finished · {missed} skipped</span></div>
              <progress aria-label={'Week ' + (i + 1) + ' finished'} className="w-full accent-green-900" value={done} max={results.length || 1} />
            </div>;
          })}
          {document.builder && <Link className={styles.textLink}
            href={'/trainer2/dev/drafts?view=builder&fromPlan=' + encodeURIComponent(next.planId)}>Plan next block</Link>}
          <BlockInsights epoch={epoch} key={[next.accountId, next.planId, next.revisionId, next.acceptedSequence].join(':')}
            groups={groups} next={next} weekIndex={weekIndex} />
          <Link className={styles.textLink} href="/trainer2?view=program">Review previous programs</Link>
        </details>}
        {!program && !train && workoutChoices}
      </section>
      {program ? <section aria-label={group?.stage.name ?? 'Week workouts'}>
        <div className={styles.sectionHead}><h2>Week {weekIndex + 1} workouts</h2><span>{finished} finished · {skipped} skipped</span></div>
        <div className={styles.programGrid}>{group?.workouts.map(({ occurrence: o }) => {
          const row = next.occurrences.find(r => r.occurrenceId === o.id);
          return <details key={o.id} data-occurrence-id={o.id} data-status={status(o)} className={`${styles.card} ${styles.programWorkout}`}>
            <summary className={styles.workoutSummary}>{o.name}
              <span className={styles.programWorkoutMeta}><span className={styles.tag}>{status(o)}</span><span>{o.positions.length} exercises · {o.positions.reduce((n, p) => n + p.targets.length, 0)} sets</span></span><span className={styles.programDisclosure} aria-hidden="true">▸</span>
            </summary>
            {row?.skip && <p className={styles.support}>Explicitly skipped · {new Date(row.skip.skippedAt).toLocaleDateString()}</p>}
            <PlannedWorkout workout={o} design program />
            {o.id === next.execution?.initial.occurrence.id ? <a className={styles.primary} href={`/trainer2/dev/executions/${next.execution.executionId}`}>Resume workout</a> :
              row?.executionId ? <a className={styles.secondary} href={`/trainer2/dev/executions/${row.executionId}`}>View results</a> : (!roadmap || (live && status(o) === 'Pending')) && <a className={styles.secondary} href={trainingUrl(next.planId)}>Back to current-week selection</a>}
          </details>;
        })}</div>
        {studioEnabled && document.builder && <Link className={styles.textLink} href={'/trainer2/dev/drafts?view=builder&fromPlan=' + encodeURIComponent(next.planId)}>Plan next block</Link>}
        <p className={styles.note}>Saved prescriptions are preserved. Build a separate draft to explore changes.</p>
        {!roadmap && advancement}
      </section> : !today && previewPanel}
    </div>
  </div>;
}
