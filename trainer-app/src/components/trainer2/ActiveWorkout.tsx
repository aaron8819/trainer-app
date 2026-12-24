'use client';
import { StudioIcon } from './StudioIcon';
import { trainingUrl } from './training-summary';
import { defaultRack } from './plate-math';
import { WorkoutClock, readClock, runningClock, toggleClock } from './WorkoutClock';
import { ExercisePreferences } from './StudioPreferences';
import { openingKey, readOpening, setupKey, readSetup } from './studio-preferences';
import { WorkoutCoach, type WorkingGoal } from './WorkoutCoach';
import { historyTrend } from '@/lib/engine/trainer2/history-trend';
import { LoggerSheet } from './LoggerSheet';
import { pilotLogger, studioEnabled, v6Logger } from './studio';
import { exerciseTitle } from './exercise-title';
import { WorkoutWarmup } from './WorkoutWarmup';
import { EquipmentResistance } from './EquipmentSetup';
import styles from './Logger.module.css';
import { canonicalJson } from '@/lib/trainer2-contracts/canonical-json';
import { AddExercise } from './AddExercise';
import { AddSet } from './AddSet';
import { ExerciseQueueDisclosure } from './ExerciseQueueDisclosure';
import { executionPositions, originalPositions } from '@/lib/engine/trainer2/execution-targets';
import { finishFormId, finishHelpId } from './FinishWorkout';
import { currentAssignment, effectiveOccurrence } from '@/lib/engine/trainer2/exercise-swap';
import { SwapExercise } from './SwapExercise';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ExecutionRead } from '@/lib/trainer2-contracts/execution';
import { assignedExerciseHistory, exerciseHistoryRead, type ExerciseHistoryRead } from '@/lib/trainer2-contracts/exercise-history';
import type { SavedSetResult } from '@/lib/trainer2-contracts/set-results';
import type { SetSkip } from '@/lib/trainer2-contracts/skip-set';
import { SetResultRow, type SetInputState } from './SetResultRow';
import { targetLabel } from './training-summary';
import { displayPounds, loadLabel, pounds } from './pound-display';
import { MuscleTags } from './MuscleTags';
import { queueOrder, restoreNavigation } from './workout-navigation';
import { RestBar } from './RestBar';
import { resolveRestSeconds } from '@/lib/engine/trainer2/rest';
import { readRest, startLocalRest, restKey, type RestState } from './rest-state';

class AssignmentChanged extends Error {}

async function fetchHistory(url: string, signal: AbortSignal, expectedAssignment?: string) {
  const response = await fetch(url, { signal, cache: 'no-store' });
  if (!response.ok) throw new Error('History unavailable');
  const value = await response.json();
  if (!expectedAssignment) return exerciseHistoryRead.parse(value);
  const page = assignedExerciseHistory.parse(value);
  if (canonicalJson(page.assignment) !== expectedAssignment) throw new AssignmentChanged();
  return page;
}

function firstUnresolvedSet(
  sets: ReadonlyArray<{ id: string }>,
  results: ReadonlyMap<string, SavedSetResult>,
  skips: readonly SetSkip[] = [],
  excludeId?: string,
) {
  return sets.find(({ id }) => id !== excludeId && !results.get(id)?.result
    && (results.has(id) || !skips.some(skip => skip.targetId === id)))?.id ?? null;
}

function queueResultLabel(result: NonNullable<SavedSetResult['result']>) {
  const load = result.measurement ? loadLabel(result.measurement).replace(/ lb (?:barbell total|per implement|machine displayed)/, ' lb') : null;
  const reps = result.reps ? `${result.reps.value}${result.reps.basis === 'perSide' ? '/side' : result.reps.basis === 'alternating' ? ' alt' : ''} reps` : null;
  return [load, reps, result.rir === null ? null : `${result.rir} RIR${result.rirSource === 'reported' ? '' : ' (unconfirmed)'}`].filter(Boolean).join(' · ');
}

const inputLabels = {
  checking: 'Checking entries…',
  unreadable: 'Entry unreadable',
  draft: 'Unsaved edits',
  saving: 'Saving…',
  unconfirmed: 'Save unconfirmed',
  conflict: 'Result changed',
} satisfies Record<Exclude<SetInputState, false>, string>;

export function ActiveWorkout({ execution, ownershipEpoch, locked, onInputState, inputStates, refresh, refreshExecution, onSwapLock }: {
  onSwapLock?: (locked: boolean) => void;
  execution: ExecutionRead; ownershipEpoch: number; locked: boolean;
  inputStates: Record<string, SetInputState>;
  onInputState: (id: string, state: SetInputState) => void;
  refreshExecution: () => Promise<ExecutionRead>;
  refresh: () => Promise<SavedSetResult[]>;
}) {
  const [rack, setRack] = useState(defaultRack);
  const [swapActive, setSwapActive] = useState(false), [additionActive, setAdditionActive] = useState(false);
  const swapLocks = useRef<Record<string, boolean>>({});
  const setDetails = useRef<HTMLDetailsElement>(null);
  const lockCallbacks = useRef<Record<string, (value: boolean) => void>>({});
  for (const key of ['add:exercise', ...executionPositions(execution).flatMap(p => [p.id, `add:${p.id}`])]) if (!lockCallbacks.current[key]) lockCallbacks.current[key] = value => {
    // Restored swaps can lock the logger before the first set is recorded.
    if (value && !key.startsWith('add:') && setDetails.current) setDetails.current.open = true;
    swapLocks.current[key] = value; const any = Object.values(swapLocks.current).some(Boolean); setSwapActive(any); setAdditionActive(Object.entries(swapLocks.current).some(([key,value]) => key.startsWith('add:') && value)); onSwapLock?.(any);
  };
  const key = `trainer2-active-set:${execution.initial.accountId}:${execution.executionId}`;
  const [navigation] = useState(() => restoreNavigation(key, executionPositions(execution)));
  const [order, setOrder] = useState(navigation.order);
  const restPreference = key + ':rest';
  const [restDefault, setRestDefault] = useState<number | undefined>(() => {
    try {
      const value = localStorage.getItem(restPreference);
      if (value !== null && ['0','60','90','120','180'].includes(value)) return Number(value);
    } catch { /* In-memory override only. */ }
    return undefined;
  });
  const [timerOpen, showTimer] = useState(false);
  const [notice, notify] = useState<SavedSetResult>();
  const [noticeSlot, mountNotice] = useState<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!notice) return;
    const timeout = setTimeout(() => notify(undefined), 5000);
    return () => clearTimeout(timeout);
  }, [notice]);
  const extraIds = new Set(execution.additions?.map(a => a.content.target.id));
  function ordered(snapshot: ExecutionRead) {
    return queueOrder(executionPositions(snapshot), order);
  }
  const displayPositions = new Map(effectiveOccurrence(execution).positions.map(p => [p.id, p]));
  const sets = ordered(execution).flatMap(owned => {
    const position = displayPositions.get(owned.displayPositionId)!;
    return owned.targets.map((target, index) => ({ id: target.id, positionId: owned.id, position,
      target: position.targets.find(t => t.id === target.displayTargetId)!, number: index + 1 }));
  });
  const firstUnrecorded = (results: SavedSetResult[]) =>
    firstUnresolvedSet(sets, new Map(results.map(r => [r.targetId, r])), execution.skips);
  const [selected, setSelected] = useState(() => navigation.selected ?? firstUnrecorded(execution.results));
  const selection = useRef({ id: selected, epoch: 0 });
  const latestExecution = useRef(execution);
  const lastConfirmedAddition = useRef<ExecutionRead | null>(null);
  const latestResults = useRef(new Map(execution.results.map(r => [r.targetId, r])));
  const mergeLatestResults = useCallback((results: readonly SavedSetResult[]) => {
    const current = new Map(latestResults.current);
    for (const result of results) {
      if (result.version >= (current.get(result.targetId)?.version ?? 0)) current.set(result.targetId, result);
    }
    latestResults.current = current;
    return current;
  }, []);
  useEffect(() => {
    latestExecution.current = execution;
    mergeLatestResults(execution.results);
  }, [execution, mergeLatestResults]);
  const timerKey = restKey(execution.initial.accountId, execution.executionId);
  const [optionsMount, setOptionsMount] = useState<HTMLDivElement | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const historyDialog = useRef<HTMLDialogElement>(null), historyTrigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const dialog = historyDialog.current;
    if (!dialog || !historyOpen) return;
    const trigger = historyTrigger.current;
    dialog.showModal();
    return () => { dialog.close(); trigger?.focus({ preventScroll: true }); };
  }, [historyOpen]);
  const [inputEpoch, setInputEpoch] = useState(0);
  const clockKey = timerKey + ':' + ownershipEpoch + ':clock';
  const [clock, setClock] = useState(runningClock);
  function updateTimers(time: typeof clock, next: RestState | null) {
    setClock(time);
    setRest(next);
    try {
      localStorage.setItem(clockKey, JSON.stringify(time));
      localStorage.setItem(timerKey, JSON.stringify(next));
    } catch { /* The active tab can still time the workout. */ }
  }
  const [rest, setRest] = useState<RestState | null>(null);
  const panel = useRef<HTMLElement>(null), heading = useRef<HTMLHeadingElement>(null), timer = useRef<HTMLDivElement>(null);
  const movement = useRef(false);
  function select(id: string | null, move = false, nextOrder = order) {
    if (nextOrder !== order) setOrder(nextOrder);
    selection.current = { id, epoch: selection.current.epoch + 1 };
    movement.current = move; setHistoryOpen(false); setSelected(id);
    if (move && id === selected) reveal();
    try { localStorage.setItem(key, JSON.stringify({ selected: id, order: nextOrder })); } catch { /* Convenience state only. */ }
  }
  function reveal() {
    const element = panel.current; if (!element) return;
    // Deliberate navigation aligns the card beneath the sticky advisory timer.
    const rect = element.getBoundingClientRect(), viewport = window.visualViewport;
    const top = (viewport?.offsetTop ?? 0) + (timer.current?.firstElementChild ? timer.current.firstElementChild.getBoundingClientRect().height + 20 : 16);
    // Focus the heading, never a numeric input: moving sets must not open the keyboard.
    heading.current?.focus({ preventScroll: true });
    if (Math.abs(rect.top - top) > 1) {
      window.scrollBy({ top: rect.top - top, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
    }
  }
  useEffect(() => { if (movement.current) { movement.current = false; reveal(); } }, [selected]);
  useEffect(() => {
    try {
      setRest(readRest(localStorage.getItem(timerKey)));
      if (studioEnabled) setClock(readClock(clockKey));
    } catch { /* Invalid convenience storage does not block logging. */ }
    // Parent keys this controller by execution.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  function dismissRest(event: string) {
    let current = rest;
    try { current = readRest(localStorage.getItem(timerKey)) ?? current; } catch { /* In-memory timer */ }
    if (current?.event !== event) return;
    const ended = { ...current, deadline: 0 };
    try { localStorage.setItem(timerKey, JSON.stringify(ended)); } catch { /* In-memory timer */ }
    setRest(ended);
  }
  function startRest(actionId: string, now: number, seconds: number) {
    let prior = rest;
    try { prior = readRest(localStorage.getItem(timerKey)) ?? prior; } catch { /* In-memory fallback. */ }
    const next = startLocalRest(prior, actionId, now, seconds);
    if (studioEnabled && clock.pausedAt && next?.event === actionId && prior?.event !== next.event) {
      updateTimers(toggleClock(clock, null, now).clock, next);
      return;
    }
    try { localStorage.setItem(timerKey, JSON.stringify(next)); } catch { /* Advisory only. */ }
    setRest(next);
  }
  const active = sets.find(s => s.id === selected);
  const count = sets.filter(s => execution.results.some(r => r.targetId === s.id && r.result)).length;
  const skippedCount = sets.filter(s => execution.skips?.some(k => k.targetId === s.id) && !execution.results.some(r => r.targetId === s.id)).length;
  const [setupVersion, refreshSetup] = useState(0);
  const preferenceKey = studioEnabled && active ? setupKey(execution.initial.accountId, ownershipEpoch, active.position) : '';
  const setup = preferenceKey ? readSetup(preferenceKey) : null;
  const initialPosition = active && execution.initial.occurrence.positions.find(p => p.id === active.position.id);
  const opening = studioEnabled && active && active.number === 1 && initialPosition &&
    currentAssignment(execution, active.positionId).version === 0 ?
    readOpening(openingKey(execution.initial.accountId, ownershipEpoch, execution.initial.revisionId,
      execution.initial.amendment, initialPosition), initialPosition) : '';
  const historyPositionId = active?.positionId;
  const historyVersion = active && currentAssignment(execution, active.positionId).version;
  const binding = studioEnabled && historyPositionId ? canonicalJson(currentAssignment(execution, historyPositionId)) : undefined;
  const historyUrl = historyPositionId && `/api/trainer2/executions/${execution.executionId}/history?positionId=${encodeURIComponent(historyPositionId)}${binding ? '&view=assigned' : ''}`;
  const [loaded, setHistoryData] = useState<(ExerciseHistoryRead & { binding?: string }) | null>(null);
  const historyData = loaded?.binding === binding && loaded?.positionId === historyPositionId &&
    loaded?.executionId === execution.executionId ? loaded : null;
  const [staleBindings, setStaleBindings] = useState<string[]>([]);
  const staleHistory = !!binding && staleBindings.includes(binding);
  const [retryHistory, retry] = useState(0);
  const loadHistory = studioEnabled || historyOpen;
  const [historyError, setHistoryError] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [olderError, setOlderError] = useState(false);
  const olderRequest = useRef<AbortController | null>(null);
  useEffect(() => {
    // Studio keeps the first page mounted when the dialog closes.
    if (!studioEnabled || historyOpen || !olderRequest.current) return;
    olderRequest.current.abort();
    olderRequest.current = null;
    retry(n => n + 1);
  }, [historyOpen]);
  useEffect(() => {
    if (!loadHistory || !historyUrl || staleHistory) return;
    const controller = new AbortController();
    setHistoryData(null); setHistoryError(false); setOlderError(false); setLoadingOlder(false);
    fetchHistory(historyUrl, controller.signal, binding)
      .then(data => {
        if (data.executionId !== execution.executionId || data.positionId !== historyPositionId) throw new Error('History identity mismatch');
        if (!controller.signal.aborted) setHistoryData({ ...data, binding });
      }).catch(error => {
        if (controller.signal.aborted) return;
        if (error instanceof AssignmentChanged && binding) setStaleBindings(prior => [...prior, binding]);
        else setHistoryError(true);
      });
    return () => { controller.abort(); olderRequest.current?.abort(); olderRequest.current = null; };
  }, [loadHistory, binding, staleHistory, historyUrl, retryHistory, historyPositionId, execution.executionId]);
  const historySessions = historyData?.sessions ?? [];
  const previousSession = historyData?.sessions[0];
  const staleWarning = <p role="alert">Exercise changed on another device. <button type="button" className="underline" onClick={() => window.location.reload()}>Reload workout</button></p>;
  let comparisonLabel = staleHistory ? 'Changed' : historyError ? 'Retry history' : 'Last time';
  if (previousSession) comparisonLabel = new Date(previousSession.finishedAt).toLocaleDateString();
  else if (historyData?.nextCursor) comparisonLabel = 'Check older';
  else if (historyData?.limited) comparisonLabel = 'Limited history';
  else if (historyData) comparisonLabel = 'No match';
  const trend = studioEnabled ? historyTrend(historySessions) : null;
  function loadOlderHistory() {
    if (!historyData?.nextCursor || !historyUrl || loadingOlder) return;
    const cursor = historyData.nextCursor, controller = new AbortController();
    olderRequest.current = controller; setLoadingOlder(true); setOlderError(false);
    fetchHistory(historyUrl + '&cursor=' + encodeURIComponent(cursor), controller.signal, binding)
      .then(page => {
        if (page.executionId !== execution.executionId || page.positionId !== historyPositionId) throw new Error('History identity mismatch');
        if (!controller.signal.aborted) setHistoryData(current => current?.nextCursor === cursor ? { ...page, binding, sessions: [...current.sessions, ...page.sessions] } : current);
      }).catch(error => {
        if (controller.signal.aborted) return;
        if (error instanceof AssignmentChanged && binding) {
          setHistoryData(null);
          setStaleBindings(prior => [...prior, binding]);
        } else setOlderError(true);
      })
      .finally(() => { if (!controller.signal.aborted) { setLoadingOlder(false); olderRequest.current = null; } });
  }
  function onSubmission(id: string) {
    const start = selection.current;
    return (results: SavedSetResult[], skips: SetSkip[] = execution.skips ?? []) => {
      if (selection.current.id !== id || selection.current.epoch !== start.epoch) return;
      const current = mergeLatestResults(results);
      if (current.get(id)?.version !== results.find(r => r.targetId === id)?.version) return;
      // Add Set can confirm while this save is in flight, before its read is rendered.
      const rendered = latestExecution.current, added = lastConfirmedAddition.current;
      const queue = added?.additions?.some(a => !rendered.additions?.some(b => b.actionId === a.actionId)) ? added : rendered;
      const queueSkips = [...(queue.skips ?? []), ...(rendered.skips ?? []), ...skips];
      const positions = ordered(queue);
      // Visiting another exercise only defers earlier work. Finish this occurrence
      // first, even when different occurrences have the same exercise name.
      const currentPosition = positions.find(position => position.targets.some(target => target.id === id));
      const nextInPosition = firstUnresolvedSet(currentPosition?.targets ?? [], current, queueSkips, id);
      const index = positions.indexOf(currentPosition!);
      const remaining = order.length ? [...positions.slice(index + 1), ...positions.slice(0, index)] : positions;
      select(nextInPosition ?? firstUnresolvedSet(remaining.flatMap(p => p.targets), current, queueSkips, id), true);
    };
  }
  function onSetAdded(latest: ExecutionRead) {
    // If the workout was ready to finish, reopen the first pending set instead.
    lastConfirmedAddition.current = latest;
    const current = mergeLatestResults(latest.results);
    if (selection.current.id !== null) return;
    select(firstUnresolvedSet(
      ordered(latest).flatMap(position => position.targets),
      current,
      [...(latestExecution.current.skips ?? []), ...(latest.skips ?? [])],
    ));
  }
  // Group consecutive saved roles only. No sorting or inferred exercise identity.
  const groups: { id: string; role: string; positions: ReturnType<typeof executionPositions> }[] = [];
  for (const owned of ordered(execution)) {
    const role = sets.find(s => s.positionId === owned.id)?.position.role ?? 'Exercises';
    if (groups.at(-1)?.role === role) groups.at(-1)!.positions.push(owned);
    else groups.push({ id: owned.id, role, positions: [owned] });
  }
  const resultsById = new Map(execution.results.map(r => [r.targetId, r]));
  function swapNotice(positionId: string, position: typeof sets[number]['position']) {
    const assignment = currentAssignment(execution, positionId);
    const swap = execution.swaps?.find(s => s.positionId === positionId && s.version === assignment.version);
    if (!swap) return null;
    const original = originalPositions(execution).find(p => p.id === position.id)!;
    return <p className="mb-2 text-xs text-slate-600">{swap.content.restoreOriginal ? `Returned to original: ${exerciseTitle(original.exercise)}` : `${exerciseTitle(original.exercise)} → ${exerciseTitle(position.exercise)} · Swapped for today`}</p>;
  }
  const exercises = sets.filter(row => row.number === 1).map(row => {
    const items = sets.filter(s => s.positionId === row.positionId);
    const next = firstUnresolvedSet(items, resultsById, execution.skips);
    return { row, next, complete: !next };
  });
  const exerciseIndex = exercises.findIndex(({ row }) => row.positionId === active?.positionId);
  const following = exercises.slice(exerciseIndex + 1).find(e => e.next);
  const coachKey = [setupVersion, execution.executionId, active?.positionId, binding].join(':');
  const [coach, setCoach] = useState<{ key: string; goal: WorkingGoal }>();
  const receiveGoal = useCallback((goal: WorkingGoal) => setCoach({ key: coachKey, goal }), [coachKey]);
  const aim = !staleHistory && coach?.key === coachKey ? coach.goal : null;
  const exerciseTools = <>{active && <button ref={historyTrigger} type="button" aria-haspopup="dialog" aria-expanded={historyOpen} className="min-h-11 min-w-20 shrink-0 rounded-full border border-slate-200 px-3 text-xs font-semibold" onClick={() => { if (historyError) retry(n => n + 1); setHistoryOpen(v => !v); }}><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="12" width="4" height="9" rx="1" /><rect x="10" y="3" width="4" height="18" rx="1" /><rect x="17" y="8" width="4" height="13" rx="1" /></svg>History</button>}
    {executionPositions(execution).map(p => <span key={p.id} hidden={active?.positionId !== p.id}><SwapExercise execution={execution} positionId={p.id} ownershipEpoch={ownershipEpoch} locked={locked || additionActive || staleHistory}
        refresh={refreshExecution} onLock={lockCallbacks.current[p.id]} onChanged={() => { setHistoryData(null); setInputEpoch(e => e+1); setHistoryOpen(false); setTimeout(reveal, 0); }} /></span>)}
  </>;
  const toolbar = <div className={styles.exerciseTools}>
        {exerciseTools}
        {active && preferenceKey && <ExercisePreferences key={[preferenceKey, active.positionId, historyVersion].join(':')}
          title={exerciseTitle(active.position.exercise)}
          loads={pilotLogger ? Array.from(new Set(historySessions.flatMap(session => session.sets.flatMap(({ result }) => {
            const m = result?.measurement;
            return m && 'value' in m ? [String(displayPounds(m.value, m.unit))] : [];
          })))).slice(0,6).reverse() : undefined}
          storageKey={preferenceKey} noteKey={JSON.stringify([preferenceKey, execution.executionId, active.positionId, historyVersion])}
          onSave={() => refreshSetup(v => v + 1)} />}
      </div>;
  const setTable = (goal: WorkingGoal) => active && <div className={styles.setTable}>
          <div><span>Set</span><button type="button" aria-haspopup="dialog" aria-label={comparisonLabel + ' · Exercise history'} onClick={() => historyTrigger.current?.click()}>{previousSession?.deload ? 'Last deload' : previousSession ? 'Last time' : comparisonLabel}</button><span>Today / aim</span><span>RIR</span></div>
          {sets.filter(row => row.positionId === active.positionId).map(row => {
            const result = resultsById.get(row.id)?.result;
            const previous = previousSession?.sets.find(r => r.number === row.number)?.result;
            const format = (r: typeof result) => {
              const m = r?.measurement;
              if (v6Logger && r?.reps && !m) return r.reps.value + ' reps';
              return r?.reps ? (m && 'value' in m ? displayPounds(m.value, m.unit) + (pilotLogger ? ' × ' : ' lb × ') : '') + r.reps.value : '—';
            };
            const index = goal?.targetIds.indexOf(row.id) ?? -1;
            const load = (index >= 0 && goal?.load) || row.target.measurement;
            const aim = (load && 'value' in load ? displayPounds(load.value, load.unit) + ' × ' : '') +
              (goal?.reps?.[index] ?? row.target.reps.min + '–' + row.target.reps.max);
            const skipped = !resultsById.has(row.id) && execution.skips?.some(k => k.targetId === row.id);
            const descriptionId = 'comparison-' + row.id;
            const today = pilotLogger && inputStates[row.id] ? 'Draft' : result ? format(result) : skipped ? 'Skipped' : aim;
            const rir = (result ? result.rir : skipped ? null : row.target.rir) ?? '—';
            const effort = result?.rir != null && result.rirSource !== 'reported' ? rir + '?' : rir;
            return <button aria-describedby={descriptionId} key={row.id} type="button" aria-label={'Select set ' + row.number} disabled={locked || swapActive}
              aria-current={row.id === selected ? 'step' : undefined} onClick={() => select(row.id, true)}>
              <span>{row.number}{pilotLogger && extraIds.has(row.id) && <sup>+</sup>}</span><span>{format(previous)}</span>
              <strong data-aim={pilotLogger && !result && !skipped}>{today}</strong>
              <span>{effort}</span>
              <span hidden id={descriptionId}>Last time {format(previous)}. {result ? 'Logged' : 'Today'} {today}. RIR {rir}{effort !== rir && ' unconfirmed'}.</span>
            </button>;
          })}
        </div>;
  const tools = studioEnabled && <div className={pilotLogger ? styles.coachGroup : 'contents'}>
    {toolbar}
    {active && (!staleHistory && 'sourceKey' in active.position && active.position.sourceKey && active.position.exercise.kind === 'catalogSnapshot' &&
      active.target.required && active.target.classification === 'working' &&
      !execution.additions?.some(a => a.content.target.id === active.id) ?
      <WorkoutCoach onGoal={pilotLogger ? receiveGoal : undefined} rack={rack} increment={setup?.increment} key={[setupVersion, execution.executionId, active.positionId, currentAssignment(execution, active.positionId).version].join(':')}
        execution={execution} positionId={active.positionId}>{setTable}</WorkoutCoach> : setTable(null))}
  </div>;
  const blockers = sets.flatMap(row => {
    const state = inputStates[row.id] ?? 'checking';
    return state ? [{ row, state }] : [];
  });
  const checking = blockers.some(item => item.state === 'checking');
  const finishBlocked = locked || swapActive || blockers.length > 0;
  const helpId = finishBlocked ? finishHelpId(execution.executionId) : undefined;
  const finishHint = locked ? 'Check status' : additionActive ? 'Adding' : swapActive ? 'Swapping'
    : checking ? inputLabels.checking : blockers.length > 1 ? `${blockers.length} sets`
    : blockers.length ? inputLabels[blockers[0].state] : null;
  return <>
    {studioEnabled && <div className={styles.sessionBar}>
      <a href={trainingUrl(execution.initial.planId)} aria-label="Back to training"><StudioIcon name="back" />{execution.initial.occurrence.name}</a>
      <WorkoutClock started={execution.initial.startedAt} clock={clock} onToggle={() => {
      let latest = rest;
      try { latest = readRest(localStorage.getItem(timerKey)); } catch { /* Local timing is optional. */ }
      const next = toggleClock(clock, rest, Date.now(), latest);
      updateTimers(next.clock, next.rest);
    }} />
      {pilotLogger ? <button type="submit" className={styles.finishLink} form={finishFormId(execution.executionId)}
        disabled={finishBlocked} aria-describedby={helpId}>Finish
        {finishHint && <small aria-hidden="true" className="block">{finishHint}</small>}</button> :
      <a className={styles.finishLink} href={'#' + finishFormId(execution.executionId)}>Finish</a>}
    </div>}
    {v6Logger ? <div className={styles.quickHelp}>
      {execution.initial.occurrence.warmup && <details>
        <summary>Warm-up</summary>
        <WorkoutWarmup text={execution.initial.occurrence.warmup} />
      </details>}
      <button type="button" onClick={() => setHelpOpen(true)} aria-haspopup="dialog">Set help</button>
      {helpOpen && <LoggerSheet title="Logging a set" close={() => setHelpOpen(false)}>
        <p>Enter the reps you completed. For a per-side target, enter reps for one side.</p>
        <p>Use the weight convention shown with the exercise. Leave an unknown weight blank. Zero records a measured value where allowed.</p>
        <p>RIR is optional. Tap the prefilled value to confirm it or enter how many more reps you could have done. Untouched targets stay unconfirmed. Zero means none.</p>
        <p>Log set saves your result. Select a logged set in the queue to correct it.</p>
      </LoggerSheet>}
    </div> : <WorkoutWarmup text={execution.initial.occurrence.warmup} />}
    <div ref={timer} className={styles.timerSlot}>{!clock.pausedAt && <RestBar storageKey={timerKey} state={rest} onChange={setRest} />}</div>
    <section ref={panel} aria-label="Active set" style={{ overflowAnchor: 'none' }} className={styles.card} data-pilot={pilotLogger || undefined}>
      {pilotLogger && <div ref={mountNotice} role="status" className={styles.notice} />}
      {active && <EquipmentResistance exercise={active.position.exercise} />}
      {studioEnabled && active ? <div className={styles.progress}>
        <div>{exerciseIndex + 1} / {exercises.length}
          <span>{(pilotLogger ? resultsById.get(active.id)?.result : resultsById.has(active.id)) ? 'Edit saved set' : count + ' logged'} ▾</span>
          <select aria-label="Jump to exercise" disabled={locked || swapActive} value={active.positionId}
            onChange={e => {
              const item = exercises.find(({ row }) => row.positionId === e.target.value);
              if (item) select(item.next ?? item.row.id, true);
            }}>
            {exercises.map(({ row, complete }, i) => <option key={row.positionId} value={row.positionId}>
              {i + 1}. {exerciseTitle(row.position.exercise)}{complete ? ' ✓' : ''}
            </option>)}
          </select>
        </div>
        <div role="progressbar" aria-valuenow={count + skippedCount} aria-valuemin={0} aria-valuemax={sets.length} aria-label="Resolved set progress">
          {exercises.map(({ row, complete }) => <span key={row.positionId} data-complete={complete} data-current={row.positionId === active.positionId} />)}
        </div>
      </div> : <div className="mb-3"><div className="flex justify-between text-xs text-slate-500"><span className="font-semibold tracking-wide">{active && execution.results.some(r => r.targetId === active.id) ? 'EDIT SAVED SET' : 'CURRENT EXERCISE'}</span><span>{count + skippedCount}/{sets.length} resolved</span></div><div role="progressbar" aria-valuenow={count + skippedCount} aria-valuemin={0} aria-valuemax={sets.length} aria-label="Resolved set progress" className="mt-2 h-1 overflow-hidden rounded-full bg-slate-100"><div className="h-full bg-black" style={{ width: `${(count + skippedCount) / sets.length * 100}%` }} /></div></div>}
      <div className="flex items-start justify-between gap-3"><div><h3 ref={heading} tabIndex={-1} className="text-lg font-semibold outline-none">{(active ? exerciseTitle(active.position.exercise) : undefined) ?? (count + skippedCount === sets.length ? 'Ready to finish' : 'Choose your next set')}</h3>
      {active && !studioEnabled && <p className={styles.context}>{active.position.role ?? 'Exercise'} · Set {active.number} of {active.position.targets.length}</p>}</div></div>
      {!active && count + skippedCount === sets.length && <button type="submit" form={finishFormId(execution.executionId)}
        disabled={finishBlocked} aria-describedby={helpId}
        className="mt-3 min-h-11 rounded-xl bg-black px-5 py-3 font-semibold text-white disabled:opacity-40">Finish workout</button>}
      {active && <p className={styles.target}>{execution.additions?.some(a => a.content.target.id === active.id) ? 'Session target · ' : studioEnabled ? '' : 'Starting target · '}{targetLabel({ ...active.target, measurement: null })}{active.target.measurement && <> · {!('value' in active.target.measurement) ? 'Bodyweight' : `${'value' in active.target.measurement ? pounds(active.target.measurement.value, active.target.measurement.unit) : ''} lb prescribed`}</>} {pilotLogger && active.position.exercise.kind === 'catalogSnapshot' && !active.target.measurement &&
        <span> · {({ barbellTotal: 'lb total', perImplement: 'lb each', machineDisplayed: 'lb stack', machinePlatesPerArm: 'lb per arm',
          machineAddedPlatesTotal: 'lb plates', smithPlatesTotal: 'lb Smith plates', addedExternal: 'lb added', bodyweightOnly: 'bodyweight',
          displayedAssistance: 'lb assistance' })[active.position.exercise.convention]}</span>}{!studioEnabled && !active.target.measurement && active.number === 1 && execution.firstSetLoads?.some(h => h.positionId === active.position.id) && ' · Last time'}</p>}
      {v6Logger && active ? <details ref={setDetails} className={styles.setDetails} open={count + skippedCount > 0 || active.number !== 1}>
        <summary>History, swap &amp; set details</summary>
        {tools}
      </details> : tools}
      {active && <>
        {staleHistory && !historyOpen && staleWarning}
        {setup?.cue && <p className="my-2 break-words rounded-lg bg-green-50 p-2 text-green-950">{setup.cue}</p>}
        <dialog ref={historyDialog} onCancel={() => setHistoryOpen(false)} aria-label="Exercise history" className={styles.historyDialog}>
          <div className={styles.sheetHead}><h2>History</h2><button type="button" onClick={() => setHistoryOpen(false)}>Close history</button></div>
          <div className={styles.sheetBody}>
          {staleHistory ? historyOpen && staleWarning : historyError ? <p role="alert">History could not be loaded. Close and reopen to retry.</p> : !historyData ? <p role="status">Loading history...</p> : <>{active && <EquipmentResistance exercise={active.position.exercise} />}
            <p className="mb-2 text-xs text-slate-600">Select sessions to compare. Latest saved results shown.</p>
            {trend && <section className="my-3 rounded-xl bg-green-50 p-4 text-green-950" aria-label="First set trend">
              <p className="text-sm">First set · same load · {trend.rows.length} matches, oldest first. Workouts may differ or be nonconsecutive.</p>
              <strong>{trend.label}</strong> · {trend.detail}
              <p>{trend.rows.map(row => row.reps + ' reps at ' + row.rir + ' RIR').join(' → ')}</p>
            </section>}
            {!historySessions.length && <p>No comparable results found in the workouts checked.</p>}
            {historySessions.map((prior, sessionIndex) => {
              const historyMeanings = [...new Set(prior.sets.flatMap(r => { const m = r.result.measurement; return m && 'value' in m ? [loadLabel(m).split(' lb ')[1]] : []; }))];
              return <details key={prior.executionId} open={sessionIndex === 0 ? true : undefined} className="border-b border-slate-200">
                <summary className="min-h-11 cursor-pointer py-3 font-semibold">{new Date(prior.finishedAt).toLocaleDateString()} - {prior.workoutName}{prior.deload === true && ' - Deload'}</summary>
                {historyMeanings.length > 0 && <p className="mb-1 text-xs text-slate-500">{historyMeanings.join(' / ')}</p>}
                <table className={styles.history}><caption className="sr-only">Results for {prior.workoutName} on {new Date(prior.finishedAt).toLocaleDateString()}</caption><thead><tr>{['Set', 'Weight', 'Reps', 'RIR'].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
                  <tbody>{prior.sets.map(r => {
                    const m = r.result.measurement, reps = r.result.reps;
                    return <tr key={r.number}><th scope="row">{r.number}</th><td>{m && 'value' in m ? `${displayPounds(m.value, m.unit)} lb` : m?.kind === 'bodyweight' ? 'Bodyweight' : v6Logger ? 'Weight not recorded' : '-'}{historyMeanings.length > 1 && m && 'value' in m && <span className="block text-[11px] text-slate-500">{loadLabel(m).split(' lb ')[1]}</span>}</td><td>{reps?.value ?? '-'}{reps && reps.basis !== 'total' && <span className="block text-[11px] text-slate-500">{reps.basis === 'perSide' ? 'per side' : 'alternating'}</span>}</td><td>{r.result?.rir ?? '-'}{r.result?.rir != null && r.result.rirSource !== 'reported' && ' (unconfirmed)'}</td></tr>;
                  })}</tbody></table>
                <a className="inline-block min-h-11 py-2 underline" href={`/trainer2/dev/executions/${prior.executionId}`}>View source workout</a>
              </details>;
            })}{historyData.limited && <p className="mt-3 text-xs text-slate-500">History stops where an earlier workout has ambiguous exercise occurrences.</p>}{historyData.nextCursor && <button type="button" className="mt-3 min-h-11 rounded-lg border border-slate-300 px-3 text-sm font-semibold" disabled={loadingOlder} onClick={loadOlderHistory}>{loadingOlder ? 'Loading...' : 'Load older workouts'}</button>}{olderError && <p role="alert" className="mt-2 text-sm">Older history could not be loaded. Try again.</p>}</>}

          </div></dialog>
      </>}
      {timerOpen && <LoggerSheet title="Rest timer" close={() => showTimer(false)}>
        <p>Workout default for this session. {setup?.rest ? "This exercise uses " + (setup.rest === "0" ? "no rest timer" : setup.rest + " seconds") + ". Change it in Setup." : "Exercise settings take priority."}</p>
        {[undefined, 0, 60, 90, 120, 180].map(seconds => <button key={seconds ?? 'default'} type="button"
          aria-pressed={restDefault === seconds} onClick={() => { setRestDefault(seconds);
            try {
              if (seconds === undefined) localStorage.removeItem(restPreference);
              else localStorage.setItem(restPreference, String(seconds));
            } catch { /* In-memory override only. */ }
            showTimer(false); }}>
          {seconds === undefined ? 'Workout default' : !seconds ? 'Off' : Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')}
          {restDefault === seconds && ' ✓'}
        </button>)}
      </LoggerSheet>}
      {sets.map(s => <SetResultRow
        pilot={pilotLogger ? {
          recover: v6Logger ? () => select(s.id, true) : undefined,
          goal: selected === s.id ? aim : null, extra: extraIds.has(s.id), step: Number(setup?.increment || 2.5),
          openTimer: () => showTimer(true),
          add: () => document.getElementById('add-' + s.positionId)?.click(),
          later: following && active ? () => {
            select(following.next, true, [...exercises.filter(e => e.row.positionId !== active.positionId).map(e => e.row.positionId), active.positionId]);
          } : undefined,
          notice: notice?.targetId === s.id && notice.actionId === resultsById.get(s.id)?.actionId &&
            !Object.values(inputStates).some(Boolean) ? noticeSlot : null,
          onClear: dismissRest,
          undo: () => { notify(undefined); select(s.id, true); },
        } : undefined}
        opening={selected === s.id ? opening : undefined} rack={rack} onRack={setRack} optionsMount={optionsMount} sessionAdded={execution.additions?.some(a => a.content.target.id === s.id) || execution.exerciseAdditions?.some(a => a.content.position.targets.some(t => t.id === s.id))} key={`${s.id}:${currentAssignment(execution, s.positionId).version}:${inputEpoch}`} assignment={currentAssignment(execution, s.positionId)} active={selected === s.id} activePanel accountId={execution.initial.accountId} ownershipEpoch={ownershipEpoch} executionId={execution.executionId}
        previous={studioEnabled && selected === s.id ? previousSession?.sets.find(r => r.number === s.number)?.result : undefined}
        restSeconds={resolveRestSeconds(s.position.role, s.target.restSeconds, restDefault, setup?.rest)}
        setCount={sets.filter(item => item.positionId === s.positionId).length} targetId={s.id} number={s.number} saved={execution.results.find(r => r.targetId === s.id)} prescription={s.target} exercise={s.position.exercise}
        rememberedOptions={execution.results.filter(r => r.result && r.targetId !== s.id && sets.some(p => p.positionId === s.positionId && p.id === r.targetId) && (!r.assignment || canonicalJson(r.assignment) === canonicalJson(currentAssignment(execution, s.positionId))))
          .sort((a, b) => b.recordedAt.localeCompare(a.recordedAt) || b.targetId.localeCompare(a.targetId))[0]
          ?? execution.setOptions?.find(h => h.positionId === s.position.id)?.result}
        firstSetLoad={execution.firstSetLoads?.find(h => h.positionId === s.position.id)?.result}
        preceding={sets.filter(p => p.positionId === s.positionId && p.number < s.number).reverse().flatMap(p => execution.results.filter(r => r.targetId === p.id && (!r.assignment || canonicalJson(r.assignment) === canonicalJson(currentAssignment(execution, s.positionId)))))}
        skipped={execution.skips?.find(k => k.targetId === s.id)} refreshExecution={refreshExecution} onReturn={() => select(firstUnrecorded(execution.results), true)}
        locked={locked || swapActive || staleHistory} onInputState={onInputState} refresh={refresh} onRest={startRest} onRecorded={pilotLogger ? notify : undefined} onSubmission={() => onSubmission(s.id)} />)}
      <div className={styles.secondary}><div ref={setOptionsMount} className={styles.optionsSlot} />
        {!studioEnabled && exerciseTools}
      </div>
    </section>
    <section aria-label="Exercise queue" className={styles.queue} data-pilot={pilotLogger || undefined}>
      {pilotLogger ? <>
        <h3>Exercise queue</h3>
        {exercises.map(({row, next}) => <div className={styles.lift} key={row.positionId}>
          <button type="button" disabled={locked || swapActive} onClick={() => select(next ?? row.id, true)}>
            {exerciseTitle(row.position.exercise)}
          </button>
          {swapNotice(row.positionId, row.position)}
          <div>
            {sets.filter(s => s.positionId === row.positionId).map(s => {
              const saved = resultsById.get(s.id)?.result;
              const skipped = !resultsById.has(s.id) && execution.skips?.some(k => k.targetId === s.id);
              const state = inputStates[s.id] ? 'draft' : saved ? 'logged' : skipped ? 'skipped' : 'open';
              return <button key={s.id} type="button" aria-pressed={selected === s.id} disabled={locked || swapActive}
                aria-label={row.position.exercise.name + (extraIds.has(s.id) ? ' extra set ' : ' set ') + s.number + ', ' + state}
                onClick={() => select(s.id, true)}>
                {s.number}{extraIds.has(s.id) && <sup>+</sup>}{state === 'draft' ? ' •' : saved ? ' ✓' : skipped ? ' –' : ''}
              </button>;
            })}
            <AddSet execution={execution} positionId={row.positionId} label={exerciseTitle(row.position.exercise)}
              ownershipEpoch={ownershipEpoch} locked={locked || swapActive || staleBindings.includes(canonicalJson(currentAssignment(execution, row.positionId)))}
              refresh={refreshExecution} onLock={lockCallbacks.current['add:' + row.positionId]} onAdded={onSetAdded} />
          </div>
        </div>)}
      </> : <><div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1"><h3 className="font-semibold">Exercise queue</h3><span className="text-xs tabular-nums text-slate-500">{count} logged · {skippedCount} skipped · {sets.length - count - skippedCount} remaining</span></div>
      {groups.map(group => <details key={group.id} open className="space-y-2"><summary className="min-h-10 cursor-pointer py-2 text-xs font-semibold uppercase tracking-wider text-slate-500">{group.role}</summary>
        {group.positions.map(owned => {
          const items = sets.filter(s => s.positionId === owned.id), position = items[0].position;
          const recordedCount = items.filter(s => execution.results.some(r => r.targetId === s.id && r.result)).length;
          const unresolved = items.filter(s => !execution.results.some(r => r.targetId === s.id && r.result)
            && (!execution.skips?.some(k => k.targetId === s.id)
              || execution.results.some(r => r.targetId === s.id))).map(s => s.id).join(',');
          return <div key={owned.id} className={styles.queueRow}>
            <button className="flex min-h-11 w-full items-center justify-between gap-3 text-left hover:text-slate-700 focus-visible:rounded-md" onClick={() => select(items.find(s => !execution.results.some(r => r.targetId === s.id && r.result) && (!execution.skips?.some(k => k.targetId === s.id) || execution.results.some(r => r.targetId === s.id)))?.id ?? items[0].id, true)}><span className="font-semibold">{exerciseTitle(position.exercise)}{sets.filter(s => s.number === 1 && s.position.exercise.kind === position.exercise.kind && s.position.exercise.name === position.exercise.name).length > 1 && ` · occurrence ${sets.filter(s => s.number === 1 && s.position.exercise.name === position.exercise.name).findIndex(s => s.positionId === owned.id)+1}`}</span><span className="shrink-0 text-xs tabular-nums text-slate-500">{recordedCount}/{items.length} logged</span></button>
            {!studioEnabled && <MuscleTags exercise={position.exercise} />}
            <ExerciseQueueDisclosure unresolved={unresolved}>
            {swapNotice(owned.id, position)}
            <div className={styles.queueSets}>{items.map(s => {
              const skipped = execution.skips?.some(k => k.targetId === s.id) && !execution.results.some(r => r.targetId === s.id);
              const saved = execution.results.find(r => r.targetId === s.id);
              return <button key={s.id} aria-label={`${exerciseTitle(position.exercise)}, set ${s.number}, ${saved?.result ? 'recorded' : skipped ? 'skipped' : 'unrecorded'}${inputStates[s.id] ? ', retained input' : ''}`} aria-pressed={selected === s.id}
                className={`min-h-11 rounded-lg border px-3 py-2 text-left text-sm tabular-nums transition-colors ${selected === s.id ? 'border-black bg-black font-medium text-white' : saved?.result ? 'border-emerald-200 bg-emerald-50/40 text-emerald-900 hover:bg-emerald-50' : skipped ? 'border-dashed border-slate-400 text-slate-600 hover:bg-slate-50' : 'border-slate-300 text-slate-700 hover:bg-slate-50'}`} onClick={() => select(s.id, true)}><span className="font-semibold">{s.number}</span><span className="ml-1.5">{saved?.result ? '· ' + queueResultLabel(saved.result) : skipped ? '· Skipped' : <span aria-hidden="true" className="inline-block h-3 w-3 rounded-full border-2 border-current align-middle" />}</span>{inputStates[s.id] ? ' •' : ''}</button>;
            })}<AddSet execution={execution} positionId={owned.id} ownershipEpoch={ownershipEpoch} locked={locked || swapActive || staleBindings.includes(canonicalJson(currentAssignment(execution, owned.id)))}
              refresh={refreshExecution} onLock={lockCallbacks.current[`add:${owned.id}`]} onAdded={onSetAdded} /></div>
            </ExerciseQueueDisclosure>
          </div>;
        })}
      </details>)}</>}
      <AddExercise execution={execution} ownershipEpoch={ownershipEpoch} locked={locked || swapActive} refresh={refreshExecution}
        onLock={lockCallbacks.current['add:exercise']} onAdded={id => select(id, true)} />
    </section>
    {finishBlocked && <section id={helpId} aria-label="Before finishing" className={styles.card}>
      {locked ? <p>Check the finish or discard request below before continuing.</p>
        : swapActive ? <p>{additionActive ? 'Resolve the pending addition before finishing.' : 'Resolve the exercise swap before finishing.'}</p>
        : checking ? <p>Checking saved entries…</p>
        : <>
          <p className="font-semibold">Before finishing</p>
          <ul>{blockers.map(({ row, state }) => <li key={row.id}>
            <button type="button" className="w-full py-2 text-left" disabled={state === 'saving'}
              onClick={() => select(row.id, true)}>
              {blockers.length > 1 && `Exercise ${exercises.findIndex(e => e.row.positionId === row.positionId) + 1} · `}
              {exerciseTitle(row.position.exercise)} · Set {row.number} · {inputLabels[state]}
              {state !== 'saving' && <span className="ml-2 underline">Review set</span>}
            </button>
          </li>)}</ul>
        </>}
    </section>}
  </>;
}
