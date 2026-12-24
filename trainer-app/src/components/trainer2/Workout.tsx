'use client';

import { readResultDraft } from './result-storage';
import { CommandRecovery, DraftRecovery, type UnreadableCommand } from './DraftRecovery';
import { ConcludePlan } from './ConcludePlan';
import { StudioIcon } from './StudioIcon';
import Link from 'next/link';
import { previewRest } from './studio-preferences';
import { fitSession } from '@/lib/engine/trainer2/session-fit';
import { StudioIron } from './StudioIron';
import { studioEnabled, v6Shell } from './studio';
import { OpeningLoads, SessionReflection } from './StudioPreferences';
import { OpeningReference, PreviousWorkoutProvider } from './OpeningReference';
import { WorkoutReviewExchange } from './WorkoutReviewExchange';
import { SessionReview } from './SessionReview';
import { PendingExerciseAmendment } from './PendingExerciseAmendment';
import { exerciseTitle } from './exercise-title';
import { WorkoutWarmup } from './WorkoutWarmup';
import { LocalDateTime } from './LocalDateTime';
import { EquipmentResistance } from './EquipmentSetup';
import { AdvanceWeek } from './AdvanceWeek';
import styles from './TrainingOverview.module.css';
import logger from './Logger.module.css';
import { orderedWorkoutGroups } from '@/lib/engine/trainer2/ordered-workouts';
import { AddExercise } from './AddExercise';
import { AddSet } from './AddSet';
import { executionPositions } from '@/lib/engine/trainer2/execution-targets';
import { ExerciseSwapHistory } from './ExerciseSwapHistory';
import { effectiveOccurrence, currentAssignment } from '@/lib/engine/trainer2/exercise-swap';
import { useCallback, useEffect, useRef, useState, Fragment, type ReactNode } from 'react';
import { z } from 'zod';
import { validateExecutionRead, nextWorkoutRead, startOccurrenceCommand, startResponse,
  type ExecutionRead, type NextWorkoutRead, type StartOccurrenceCommand } from '@/lib/trainer2-contracts/execution';
import type { DraftDocument } from '@/lib/trainer2-contracts/draft';
import { canonicalJson } from '@/lib/trainer2-contracts/canonical-json';
import { SkipWorkout } from './SkipWorkout';
import type { SkipOccurrenceCommand } from '@/lib/trainer2-contracts/skip-occurrence';
import { DiscardWorkout } from './DiscardWorkout';
import { FinishWorkout } from './FinishWorkout';
import { restKey } from './rest-state';
import { ActiveWorkout } from './ActiveWorkout';
import { SetResultRow, resultLabel, type SetInputState } from './SetResultRow';
import { control } from './DraftEditor';
import { TrainingOverview, PlannedWorkout } from './TrainingOverview';
import { TrainingHomeLoading } from './TrainingHomeLoading';
import { effortSummary, targetLabel, trainingUrl } from './training-summary';
import { fetchWithRecovery } from './request-recovery';
import { useTrainer2Destination } from './Trainer2Shell';

// Reuse only display defaults from this mounted execution. A changed assignment,
// addition or lifecycle needs new compatibility checks from the full reader.
export function applyResultRead(current: ExecutionRead, next: ExecutionRead): ExecutionRead | null {
  if (current.executionId !== next.executionId || current.contentHash !== next.contentHash ||
    current.initial.accountId !== next.initial.accountId || current.lifecycle !== 'Open' || next.lifecycle !== 'Open') return null;
  for (const key of ['swaps', 'exerciseAdditions', 'additions'] as const) {
    const before = current[key] ?? [], after = next[key] ?? [];
    if (before.length !== after.length || before.some((row, i) => row.actionId !== after[i].actionId)) return null;
  }
  return { ...next, previous: current.previous, firstSetLoads: current.firstSetLoads, setOptions: current.setOptions };
}

// Both reads are validated; retain accepted identities and newer evidence against delayed snapshots.
export function mergeExecutionRead(current: ExecutionRead | null, value: ExecutionRead): ExecutionRead {
  if (!current) return value;
  if (current.exerciseAdditions?.some(a => !value.exerciseAdditions?.some(v => v.actionId === a.actionId)) || current.additions?.some(a => !value.additions?.some(v => v.actionId === a.actionId)) ||
    executionPositions(current).some(p => currentAssignment(current, p.id).version > currentAssignment(value, p.id).version) ||
    (current.lifecycle !== 'Open' && value.lifecycle === 'Open')) return current;
  return { ...value,
    skips: [...(value.skips ?? []), ...(current.skips ?? []).filter(p => !value.skips?.some(s => s.targetId === p.targetId))],
    history: [...(value.history ?? []), ...(current.history ?? []).filter(p => !value.history?.some(r => r.targetId === p.targetId && r.version === p.version))],
    results: value.results.map(r => {
      const prior = current.results.find(p => p.targetId === r.targetId);
      return prior && prior.version > r.version ? prior : r;
    }).concat(current.results.filter(p => !value.results.some(r => r.targetId === p.targetId))),
  };
}

export function WorkoutPrescription({ workout, resultRow, previous }: { workout: DraftDocument['occurrences'][number]; resultRow?: (positionId: string, targetId: string, number: number) => ReactNode; previous?: (positionId: string) => ReactNode }) {
  if (!resultRow) return <PlannedWorkout workout={workout} />;
  return <div className="space-y-4"><h3 className="text-xl font-semibold">{workout.name}</h3><WorkoutWarmup text={workout.warmup} />{workout.positions.map(p =>
    <section key={p.id} className="rounded-xl border border-slate-200 bg-white p-3 sm:p-4"><div className="flex flex-wrap justify-between gap-1"><h4 className="font-semibold">{exerciseTitle(p.exercise)}</h4><span className="text-xs text-slate-500">{p.role}</span></div>
      <EquipmentResistance exercise={p.exercise} />
      {p.exercise.variation && <p className="text-sm text-slate-600">{p.exercise.variation}</p>}
      {previous?.(p.id)}
      <ol className="mt-3 divide-y divide-slate-100">{p.targets.map((t, i) => <li key={t.id} className="py-2 text-sm">
        <p className="text-xs text-slate-500">Set {i + 1} · {targetLabel(t)}</p>{resultRow(p.id, t.id, i + 1)}
      </li>)}</ol></section>)}</div>;
}

// Only the lock owner mounts draft readers, server reads and command handlers.
// A queued tab always starts from a fresh server snapshot after handoff.
export function Workout(props: Parameters<typeof OwnedWorkout>[0]) {
  const [owned, setOwned] = useState('');
  const [failed, setFailed] = useState(false);
  const key = 'trainer2-logger:' + props.accountId;
  useEffect(() => {
    if (!navigator.locks) {
      queueMicrotask(() => setFailed(true));
      return;
    }
    const controller = new AbortController();
    let release: (() => void) | undefined;
    const close = () => { controller.abort(); release?.(); };
    const restore = (event: PageTransitionEvent) => { if (event.persisted) window.location.reload(); };
    window.addEventListener('pagehide', close);
    window.addEventListener('pageshow', restore);
    void navigator.locks.request(key, { signal: controller.signal }, async () => {
      if (controller.signal.aborted) return;
      await new Promise<void>(resolve => { release = resolve; setOwned(key); });
    }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => {
      window.removeEventListener('pagehide', close);
      window.removeEventListener('pageshow', restore);
      close();
    };
  }, [key]);
  if (failed) return <p role="alert">Safe workout editing requires browser locks. Open Trainer over HTTPS in a current browser.</p>;
  if (owned !== key) return <p role="status">Waiting for workout access. Close the other Trainer workout tab to continue here automatically.</p>;
  return <OwnedWorkout {...props} />;
}

function OwnedWorkout({ accountId, ownershipEpoch, planId, executionId, onPlanComplete, document, studioView, program = false }: { accountId: string; ownershipEpoch: number; planId?: string; executionId?: string; onPlanComplete?: () => void; document?: DraftDocument; studioView?: 'train' | 'progress'; program?: boolean }) {
  const [next, setNext] = useState<z.infer<typeof nextWorkoutRead> | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [execution, setExecution] = useState<ExecutionRead | null>(null);
  useTrainer2Destination(execution?.initial.planId ?? planId, false, execution?.lifecycle === 'Open');
  const [pending, setPending] = useState<StartOccurrenceCommand | null>(null);
  const [recovery, setRecovery] = useState<UnreadableCommand | null>(null);
  const [busy, setBusy] = useState(false), [skipLocked, setSkipLocked] = useState(true);
  const [message, setMessage] = useState('Loading workout…');
  const [advanceLocked, setAdvanceLocked] = useState(true);
  const [amendmentLocked, setAmendmentLocked] = useState(true);
  const [swapLocked, setSwapLocked] = useState(false);
  const [finishedMessage, setFinishedMessage] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [inputStates, setInputStates] = useState<Record<string, SetInputState>>({});
  const [finishLocked, setFinishLocked] = useState(false), [discardLocked, setDiscardLocked] = useState(false);
  const onInputState = useCallback((targetId: string, state: SetInputState) => {
    setInputStates(current => current[targetId] === state ? current : { ...current, [targetId]: state });
  }, []);
  useEffect(() => {
    if (execution && execution.lifecycle !== 'Open') {
      try { localStorage.removeItem(restKey(accountId, execution.executionId)); } catch { /* Advisory storage only. */ }
    }
  }, [accountId, execution]);
  const generation = useRef(0), inFlight = useRef(false), latestNextSequence = useRef('0');
  const storageKey = `trainer2-start:${accountId}:${planId}`;
  const url = (id: string) => `/trainer2/dev/executions/${id}`;
  async function load(token = ++generation.current, expectedSkip?: SkipOccurrenceCommand, skipCompleted?: boolean, publish = true, resultBase?: ExecutionRead): Promise<ExecutionRead | NextWorkoutRead | undefined> {
    setFailed(false);
    try {
      const response = await fetchWithRecovery(executionId ? `/api/trainer2/executions/${executionId}${resultBase ? '?view=results' : ''}` : `/api/trainer2/plans/${planId}/next`, { cache: 'no-store' }, () => token === generation.current);
      const body = await response.json();
      if (!response.ok) throw new Error(body.error === 'INVALID_START_SNAPSHOT' ? 'The saved workout prescription is unavailable. It cannot be rebuilt safely.' : 'Could not load this workout. Reload to try again.');
      if (executionId) {
        const read = await validateExecutionRead(body, accountId, executionId);
        const value = resultBase ? applyResultRead(resultBase, read) : read;
        if (!value) return load(token);
        if (publish && token === generation.current) setExecution(current => mergeExecutionRead(current, value));
        if (token === generation.current) setMessage('');
        return value;
      } else {
        const value = nextWorkoutRead.parse(body);
        if (value.accountId !== accountId || value.planId !== planId || (value.execution && value.execution.initial.accountId !== accountId)) throw new Error('Invalid workout response');
        if (value.execution) await validateExecutionRead(value.execution, accountId);
        if (expectedSkip && (BigInt(value.acceptedSequence) <= BigInt(expectedSkip.expected.acceptedSequence) || !value.occurrences.some(o => o.occurrenceId === expectedSkip.target.occurrenceId &&
          o.status === 'Skipped' && o.skip?.actionId === expectedSkip.actionId && o.skip.revisionId === expectedSkip.expected.planRevisionId && o.skip.planCompleted === skipCompleted)))
          throw new Error('Skip readback could not be confirmed.');
        if (token !== generation.current || BigInt(value.acceptedSequence) < BigInt(latestNextSequence.current)) throw new Error('Superseded workout read');
        latestNextSequence.current = value.acceptedSequence;
        if (value.lifecycle === 'Completed') onPlanComplete?.();
        setNext(value);
        const members = value.week?.occurrenceIds ?? (document ? orderedWorkoutGroups(document).find(g => g.workouts.some(w => w.occurrence.id === (value.occurrence ?? value.execution?.initial.occurrence)?.id))?.workouts.map(w => w.occurrence.id) : value.eligibleOccurrenceIds) ?? [];
        setSelectedId(current => current && members.includes(current) ? current : value.execution?.initial.occurrence.id && members.includes(value.execution.initial.occurrence.id) ? value.execution.initial.occurrence.id : value.occurrence?.id ?? members[0] ?? null);
        const receiptKey = 'trainer2-finished:' + accountId + ':' + planId;
        const finishedId = sessionStorage.getItem(receiptKey);
        if (finishedId && value.occurrences.some(o => o.executionId === finishedId && o.status === 'Finished')) { setFinishedMessage(finishedId); sessionStorage.removeItem(receiptKey); }
        setMessage('');
        return value;
      }
      if (token === generation.current) setMessage('');
    } catch (error) { if (token === generation.current) { setFailed(true); setMessage(error instanceof z.ZodError ? 'The workout response could not be confirmed. Reload to recover current state.' : error instanceof Error ? error.message : 'Could not load workout.'); } }
  }
  useEffect(() => {
    const token = ++generation.current;
    try {
      const stored = planId && readResultDraft(storageKey);
      if (planId && stored != null) {
        const command = startOccurrenceCommand.parse(JSON.parse(stored));
        if (command.originatingAccountId !== accountId || command.target.planId !== planId) throw new Error('Invalid pending request');
        setPending(command); setMessage('Start could not be confirmed. Check again to recover the original request.');
        void load(token);
      } else void load(token);
    } catch { setRecovery({ storageKey, request: 'start request' }); }
    // This is a request counter, not a DOM ref; invalidate the latest read on unmount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    return () => { ++generation.current; };
    // Parent keys this component by account and subject; pending command survives reload.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    // Refresh authoritative state on return from another tab. A pending command
    // remains exact and recoverable; reads never replace or resubmit its intent.
    const refresh = () => { if (!inFlight.current && !pending && (program || (!skipLocked && !advanceLocked)) && document !== undefined) void load(); };
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending, skipLocked, advanceLocked, document, program]);
  async function submit(command: StartOccurrenceCommand) {
    if (inFlight.current) return;
    inFlight.current = true; setBusy(true);
    const token = generation.current;
    try { localStorage.setItem(storageKey, canonicalJson(command)); }
    catch { inFlight.current = false; setBusy(false); setFailed(true); setMessage('Browser storage is unavailable. Enable it and reload before starting.'); return; }
    try {
      setPending(command); setMessage('Starting workout…');
      const response = await fetch('/api/trainer2/executions/start', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: canonicalJson(command) });
      const parsed = startResponse.parse(await response.json());
      if (token !== generation.current) return;
      const out = parsed.outcome;
      if (out.actionId !== command.actionId || (out.status === 'Accepted' && (!response.ok || out.result.planId !== planId || out.result.revisionId !== command.expected.planRevisionId || out.result.occurrenceId !== command.target.occurrenceId))) throw new Error('Unbound outcome');
      localStorage.removeItem(storageKey); setPending(null);
      if (out.status === 'Accepted') { window.location.assign(url(out.result.executionId)); return; }
      setFailed(true); setMessage(out.code === 'ALREADY_STARTED' ? 'This workout has already started. Reload to continue it.' : out.code === 'UNRESOLVED_EXCLUSION' ? 'An exercise exclusion prevents starting. Review your exclusions before trying again.' : 'The workout state changed or this start is unavailable. Reload the current workout.');
    } catch { if (token === generation.current) setMessage('Start could not be confirmed. Check again to recover the original request.'); }
    finally { inFlight.current = false; if (token === generation.current) setBusy(false); }
  }
  function start() {
    if (!next || !selectedWorkout || next.execution || !(next.eligibleOccurrenceIds ?? [next.occurrence?.id]).includes(selectedWorkout.id) || busy || pending || failed || skipLocked || advanceLocked || amendmentLocked) return;
    const command: StartOccurrenceCommand = { schemaVersion: 1, commandType: 'StartOccurrence', actionId: crypto.randomUUID(),
      deviceId: crypto.randomUUID(), originatingAccountId: accountId, ownershipEpoch, dependsOn: [],
      target: { planId: next.planId, occurrenceId: selectedWorkout.id }, expected: { planRevisionId: next.revisionId, instructionEpoch: next.instructionEpoch, amendmentVersion: next.amendment?.version ?? 0 }, intent: {} };
    void submit(command);
  }
  const lastSkipped = next?.occurrences.filter(o => o.status === 'Skipped').at(-1);
  const effectiveDocument = document && next?.effectiveOccurrences ? { ...document, occurrences: next.effectiveOccurrences } : document;
  const selectedWorkout = effectiveDocument?.occurrences.find(o => o.id === selectedId) ?? (next?.occurrence?.id === selectedId ? next.occurrence : null);
  if (recovery) return <DraftRecovery {...recovery} />;
  if (document && !next && !executionId && !pending) return <TrainingHomeLoading
    name={document.name} today={!studioView} program={program} error={failed ? message : undefined}
    onRetry={() => void load()} />;
  return <CommandRecovery.Provider value={setRecovery}>
    <div className="space-y-4">{next && !executionId && <PendingExerciseAmendment program={program} key={`amendment:${accountId}:${next.planId}`} next={next} ownershipEpoch={ownershipEpoch} onLock={setAmendmentLocked} refresh={async () => { const result = await load(); if (!result || !("occurrences" in result)) throw new Error("Read failed"); return result; }} />}{finishedMessage && <p role="status" className="rounded-xl bg-teal-100 p-4 text-teal-950">Workout finished. <a className="underline" href={url(finishedMessage)}>View saved results</a></p>}{message && (!document || !next || executionId || program) && <p role="status">{message}</p>}
    {pending && next && (!document || executionId || program) && <button className={control} disabled={busy} onClick={() => void submit(pending)}>Check again</button>}
    {failed && (!pending || !next) && (!document || !next || executionId || program) && <button className={control} onClick={() => void load()}>Reload workout</button>}
    {execution && <section className={logger.screen} data-studio={studioEnabled || undefined}>
      {v6Shell && execution.lifecycle === 'Finished' && <SessionReview execution={execution} />}
      {(!studioEnabled || execution.lifecycle !== 'Open') && <>{!(v6Shell && execution.lifecycle === 'Finished') && <h2 className="text-xl font-semibold">{execution.lifecycle === 'Discarded' ? 'Workout attempt discarded' : execution.lifecycle === 'Finished' ? 'Workout finished' : execution.initial.occurrence.name}</h2>}
      <p className="text-slate-600">{execution.lifecycle === 'Discarded' ? 'This attempt was discarded. Its original start and prescription are retained. Discarding this attempt did not complete or skip the scheduled workout.' : execution.lifecycle === 'Finished' ? 'Latest saved results appear below. Corrections preserve completion and the original targets. Result history shows what was acknowledged at finish.' : ''}</p>
      {execution.discard && <p>Started {execution.initial.startedAt}. Discarded {execution.discard.discardedAt}.</p>}
      {execution.finish && <p className="text-sm text-slate-600">
        Started <LocalDateTime value={execution.initial.startedAt} />.
        {' '}Finished <LocalDateTime value={execution.finish.finishedAt} />.
        {' '}Later correction times appear in result history.
      </p>}
      {studioEnabled && execution.lifecycle === 'Finished' && <>{!v6Shell && <SessionReview execution={execution} />}<SessionReflection key={execution.executionId} account={accountId} epoch={ownershipEpoch} id={execution.executionId} /></>}
      {execution.lifecycle === 'Finished' && <ExerciseSwapHistory execution={execution} />}
      {execution.lifecycle === 'Finished' && execution.initial.occurrence.positions.map(p => { const changed = effectiveOccurrence(execution).positions.find(e => e.id === p.id)!; return execution.swaps?.some(s => s.positionId === executionPositions(execution).find(o => o.sourcePositionId === p.id)?.id) ? <p key={p.id}>{exerciseTitle(changed.exercise)} · originally {exerciseTitle(p.exercise)}</p> : null; })}<p className="font-medium text-teal-800">{execution.initial.stage.name} · {effortSummary(effectiveOccurrence(execution))}</p><a className="inline-block min-h-11 py-2 text-sm text-teal-800 underline" href={trainingUrl(execution.initial.planId)}>Back to training</a></>}

      {execution.lifecycle === 'Finished' && <WorkoutReviewExchange execution={execution} />}
      {execution.lifecycle === 'Open' ? <ActiveWorkout key={`active:${execution.executionId}`} execution={execution} ownershipEpoch={ownershipEpoch} locked={finishLocked || discardLocked} inputStates={inputStates} onInputState={onInputState} onSwapLock={setSwapLocked}
        refreshExecution={async () => { const value = await load(); if (!value || !('results' in value)) throw new Error('Read failed'); return value; }}
        refresh={async () => { const value = await load(undefined, undefined, undefined, true, execution); if (!value || !('results' in value)) throw new Error('Read failed'); return value.results; }} /> : <WorkoutPrescription workout={effectiveOccurrence(execution)} previous={positionId => {
        const prior = execution.previous?.find(p => p.positionId === positionId);
        return prior ? <aside className="mt-2 rounded-lg bg-teal-50 p-3 text-xs text-teal-950"><a className="font-semibold underline" href={url(prior.executionId)}>Previous · {prior.workoutName} · {new Date(prior.finishedAt).toLocaleDateString()}</a><p className="mt-1">Previous exercise results · latest corrections</p><ul>{prior.results.map(r => <li key={r.targetId}>{resultLabel(r.result)}</li>)}</ul></aside> : <p className="mt-2 text-xs text-slate-500">No comparable previous performance.</p>;
      }} resultRow={(positionId, targetId, number) => {
        const owned = executionPositions(execution).find(p => p.displayPositionId === positionId)!.targets.find(t => t.displayTargetId === targetId)!;
        const refresh = async () => { const value = await load(); if (!value || !('results' in value)) throw new Error('Read failed'); return value.results; };
        const saved = execution.results.find(r => r.targetId === owned.id);
        return <Fragment key={owned.id}>{(execution.additions?.some(a => a.content.target.id === owned.id) || execution.exerciseAdditions?.some(a => a.content.position.targets.some(t => t.id === owned.id))) && <p className="text-xs text-slate-500">Added during workout</p>}{execution.finish?.unknownTargetIds.includes(owned.id) && !saved?.result && !execution.skips?.some(s => s.targetId === owned.id) && <p className="text-sm text-slate-600">Skipped at finish · no performed result.</p>}{execution.skips?.some(s => s.targetId === owned.id) && <p className="text-sm text-slate-600">{saved ? 'Previously skipped; subsequently recorded. See result history.' : 'Explicitly skipped · no performed result.'}</p>}<SetResultRow key="ongoing" accountId={accountId} ownershipEpoch={ownershipEpoch} executionId={execution.executionId}
          readOnly={execution.lifecycle !== 'Open'} retainedOnly={execution.lifecycle !== 'Open'} locked={finishLocked || discardLocked} onInputState={onInputState} targetId={owned.id} number={number} saved={saved} prescription={effectiveOccurrence(execution).positions.find(p => p.id === positionId)!.targets.find(t => t.id === targetId)} exercise={effectiveOccurrence(execution).positions.find(p => p.id === positionId)!.exercise} refresh={refresh} />
          {execution.lifecycle === 'Finished' && <SetResultRow key="historical" accountId={accountId} ownershipEpoch={ownershipEpoch} executionId={execution.executionId}
            historical exercise={effectiveOccurrence(execution).positions.find(p => p.id === positionId)!.exercise} history={execution.history?.filter(r => r.targetId === owned.id)} finishVersion={execution.finish?.expected.results.find(r => r.targetId === owned.id)?.resultVersion}
            targetId={owned.id} number={number} saved={saved} refresh={refresh} />}</Fragment>;
      }} />}
      {execution.lifecycle !== 'Open' && <AddExercise execution={execution} ownershipEpoch={ownershipEpoch} locked refresh={async () => { const value = await load(); if (!value || !('results' in value)) throw new Error('Read failed'); return value; }} />}
      {execution.lifecycle !== 'Open' && executionPositions(execution).map(p => <AddSet key={p.id} execution={execution} positionId={p.id} ownershipEpoch={ownershipEpoch} locked refresh={async () => { const value = await load(); if (!value || !('results' in value)) throw new Error('Read failed'); return value; }} />)}
      <FinishWorkout key={execution.executionId} execution={execution} ownershipEpoch={ownershipEpoch}
        blocked={swapLocked || discardLocked || executionPositions(execution).some(p => p.targets.some(t => inputStates[t.id] !== false))}
        onFinished={v6Shell ? undefined : () => {
          try {
            localStorage.removeItem(restKey(accountId, execution.executionId));
            sessionStorage.setItem('trainer2-finished:' + accountId + ':' + execution.initial.planId, execution.executionId);
          } catch { /* Completion is already confirmed; navigation remains safe. */ }
          window.location.assign(trainingUrl(execution.initial.planId));
        }}
        onLock={setFinishLocked} checkResults={async () => { if (!await load()) throw new Error('Read failed'); }}
        refresh={async () => {
          const token = ++generation.current;
          const value = await load(token, undefined, undefined, false);
          if (!value || value.lifecycle !== 'Finished' || token !== generation.current) throw new Error('Completion read failed');
          if (v6Shell) setExecution(current => mergeExecutionRead(current, value));
        }} />
      <DiscardWorkout key={`discard:${execution.executionId}`} execution={execution} ownershipEpoch={ownershipEpoch}
        blocked={swapLocked || finishLocked || executionPositions(execution).some(p => p.targets.some(t => inputStates[t.id] !== false))}
        onLock={setDiscardLocked} checkResults={async () => { if (!await load()) throw new Error('Read failed'); }} refresh={async () => { const value = await load(); if (!value || value.lifecycle !== 'Discarded') throw new Error('Discard read failed'); }} />
      </section>}
    {next && !execution && (() => {
      const selectedRow = next.occurrences.find(o => o.occurrenceId === selectedWorkout?.id);
      const selectedOpen = !!selectedWorkout && !!next.execution && selectedWorkout.id === next.execution.initial.occurrence.id;
      const previewMessage = message || (selectedRow?.status === 'Skipped' ? 'Explicitly skipped. The saved prescription is retained below.' : next.execution && !selectedOpen ? 'Finish or discard the open workout before starting another.' : next.lifecycle === 'Completed' ? 'Program complete. Saved workouts remain available for review.' : '');
      const eligible = !!selectedWorkout && (next.eligibleOccurrenceIds ?? [next.occurrence?.id]).includes(selectedWorkout.id);
      const alternate = eligible && !!next.occurrence && selectedWorkout?.id !== next.occurrence.id;
      const previewWorkout = selectedOpen ? next.execution!.initial.occurrence : selectedWorkout;
      const timedPreview = studioEnabled && previewWorkout && !selectedOpen
        ? previewRest(previewWorkout, accountId, ownershipEpoch) : previewWorkout;
      const daily = v6Shell && document && !program && studioView !== 'progress';
      const first = daily && studioView !== 'train' && eligible && !next.execution && !pending
        ? previewWorkout?.positions.find(p => p.targets.length) : undefined;
      const day = effectiveDocument?.occurrences.filter(o => o.stageId === previewWorkout?.stageId).findIndex(o => o.id === previewWorkout?.id) ?? -1;
      const Hero = studioEnabled && document ? 'div' : Fragment;
      const skipAction = <SkipWorkout key={`skip:${accountId}:${next.planId}`} next={next} selectedOccurrence={selectedWorkout ?? undefined} ownershipEpoch={ownershipEpoch}
          blocked={busy || failed || !!pending || advanceLocked || amendmentLocked} onLock={setSkipLocked} refresh={async (command, planCompleted) => {
            const value = await load(undefined, command, planCompleted); if (!value || !('occurrences' in value)) throw new Error('Plan read failed');
          }} />;
      const content = <div className={styles.workoutPreview} data-workout-preview data-train={studioView === 'train' || undefined}>
        <Hero>
        {studioEnabled && document && studioView !== 'train' && <StudioIron workoutName={previewWorkout?.name} />}
        {studioEnabled && document && (eligible || selectedOpen) ?
          <p className={styles.day}>{selectedOpen ? 'In progress' : alternate ? 'Selected' : 'Up next'}{day >= 0 && ' · Day ' + (day + 1)}</p> :
        <div className={styles.previewHeading}><p className={styles.eyebrow}>{selectedRow?.status === 'Finished' || selectedRow?.status === 'Skipped' ? 'Workout review' : 'Workout preview'}</p>
          <span className={styles.tag}>{selectedOpen ? 'In progress' : selectedRow?.status === 'Finished' ? 'Finished' : selectedRow?.status ?? 'No workout selected'}</span></div>}
        <h2>{previewWorkout?.name ?? (next.lifecycle === 'Completed' ? 'Plan complete' : 'Week complete')}</h2>
        {studioEnabled && alternate && !next.execution && <p className={styles.support}>Next in program order · {next.occurrence?.name}</p>}
        {previewWorkout && <p className={styles.support}>{previewWorkout.positions.length} exercises · {previewWorkout.positions.reduce((n, p) => n + p.targets.length, 0)} sets</p>}
        {studioEnabled && document && eligible && !selectedOpen && previewWorkout?.positions.some(p => p.targets.length) &&
          <a className={styles.adjust} href="#studio-time" onClick={event => event.currentTarget.ownerDocument.getElementById('studio-time')?.setAttribute('open', '')}>
            <StudioIcon name="timer" />~{fitSession(timedPreview!, { minutes: 45 }).full} min · {daily ? 'Adjust preview' : 'Preview timing'} <StudioIcon name="right" />
          </a>}
        {first && previewWorkout && <div className={styles.firstSet}>
          <span>First set</span>
          <strong>{exerciseTitle(first.exercise)}</strong>
          {first.exercise.kind === 'catalogSnapshot' && first.exercise.loadKind !== 'bodyweight' &&
            <OpeningReference key={[next.accountId, next.revisionId, next.acceptedSequence, first.id].join(':')}
              next={next} workout={previewWorkout} focus={first} />}
          <p>{targetLabel(first.targets[0])}</p>
        </div>}
        <div className={styles.previewActions}>
        {pending && document ? <button className={styles.primary} disabled={busy} onClick={() => void submit(pending)}>Check again</button> : failed && document ? <button className={styles.primary} onClick={() => void load()}>Reload workout</button> : selectedOpen ? <a className={styles.primary} href={url(next.execution!.executionId)}>Resume workout</a> :
          selectedRow?.executionId ? <a className={styles.primary} href={url(selectedRow.executionId)}>View results</a> :
          daily && next.execution ? <a className={styles.primary} href={url(next.execution.executionId)}>Resume {next.execution.initial.occurrence.name}</a> :
          eligible ? <button className={styles.primary} disabled={busy || !!pending || failed || !!next.execution || skipLocked || advanceLocked || amendmentLocked} onClick={start}><svg className={styles.actionIcon} aria-hidden="true" viewBox="0 0 24 24" fill="currentColor"><path d="M8 4v16l12-8z" /></svg>Start workout{studioEnabled && <StudioIcon name="arrow" />}</button> : null}
        {!studioEnabled && skipAction}
        </div>
        {document && previewMessage && <p role="status" className={styles.previewFeedback}>{previewMessage}</p>}
        {!document && message === '' && !previewWorkout && <p className={styles.support}>Program complete. Saved workouts remain available for review.</p>}
        </Hero>
        {daily && studioView !== 'train' && <Link className={styles.lineupLink} prefetch={false} href={trainingUrl(next.planId) + '&view=train'}>
          View lineup <StudioIcon name="right" />
        </Link>}
        {studioEnabled && studioView !== 'train' && eligible && !next.execution && !pending && previewWorkout &&
          <OpeningLoads next={next} epoch={ownershipEpoch} workout={previewWorkout} featuredId={first?.id} />}
        {previewWorkout && (daily && studioView === 'train'
          ? <details className={styles.trainPlan} key={previewWorkout.id}>
              <summary>Workout details · {effortSummary(previewWorkout)}</summary>
              <PlannedWorkout workout={timedPreview!} design hideLoad />
            </details>
          : <PlannedWorkout workout={timedPreview!} design={!!document} hideLoad />)}
        {studioEnabled && skipAction}
      </div>;
      const preview = daily && previewWorkout && eligible && !next.execution && !pending
        ? <PreviousWorkoutProvider next={next} workout={previewWorkout}>{content}</PreviousWorkoutProvider>
        : content;
      const advancement = <AdvanceWeek key={`advance:${accountId}:${next.planId}`} next={next} ownershipEpoch={ownershipEpoch}
        blocked={busy || failed || !!pending || amendmentLocked || (!program && skipLocked)} onLock={setAdvanceLocked} refresh={async () => {
          const value = await load(); if (!value || !('occurrences' in value)) throw new Error('Plan read failed'); return value;
        }} />;
      return document ? <TrainingOverview studioView={studioView} epoch={ownershipEpoch} document={effectiveDocument!} next={next} program={program} selectedId={selectedId ?? undefined}
        locked={busy || !!pending || failed || skipLocked} onSelect={setSelectedId} preview={preview} advancement={advancement} /> :
        <>{!program && preview}{advancement}</>;
    })()}
    {program && next && <><Link className="inline-block py-3 underline" href="/trainer2?view=program">Previous programs and drafts</Link>
      <ConcludePlan key={next.acceptedSequence} next={next} ownershipEpoch={ownershipEpoch} /></>}
    {lastSkipped && !program && !execution && <p className="sr-only">Skipped: {lastSkipped.name}, {lastSkipped.stageName}.</p>}

  </div></CommandRecovery.Provider>;
}
