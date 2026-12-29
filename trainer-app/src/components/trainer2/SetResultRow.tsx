'use client';
import { PlateGuide } from './PlateGuide';
import { defaultRack, type Rack } from './plate-math';
import { studioEnabled, v6Logger } from './studio';
import { skipSetCommand, skipSetResponse, type SkipSetCommand, type SetSkip } from '@/lib/trainer2-contracts/skip-set';
import { assignmentBinding, type AssignmentBinding } from '@/lib/trainer2-contracts/exercise-swap';
import type { ExecutionRead } from '@/lib/trainer2-contracts/execution';
import { useEffect, useRef, useState } from 'react';
import { LoggerSheet } from './LoggerSheet';
import { createPortal } from 'react-dom';
import { compatibleCatalogResult, compatibleStartingLoad, compatibleSetOptions, startingPounds } from '@/lib/engine/trainer2/logging-prefill';
import { pounds, loadLabel } from './pound-display';
import { isSingleArmRecording, recordingTip } from './recording-display';
import { z } from 'zod';
import { performedResult, savedSetResult, resultMutationCommand, setResultResponse,
  type PerformedResult, type SavedSetResult, type SetResultCommand } from '@/lib/trainer2-contracts/set-results';
import { canonicalJson } from '@/lib/trainer2-contracts/canonical-json';
import { DraftRecovery } from './DraftRecovery';
import { readResultDraft, replaceResultDraft } from './result-storage';
import { fetchWithRecovery } from './request-recovery';
import type { DraftDocument } from '@/lib/trainer2-contracts/draft';
import styles from './Logger.module.css';
import { control as baseControl } from './DraftEditor';
const control = `${baseControl} min-h-11 min-w-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700`;
const fieldControl = styles.numeric;
const stepControl = styles.step;
const fieldLabel = styles.fieldLabel;

// Active, hidden and historical editors share one guard until the last draft clears.
let guardedDrafts = 0;
function beforeUnload(event: BeforeUnloadEvent) {
  event.preventDefault();
  event.returnValue = '';
}
function confirmNavigation(event: MouseEvent) {
  if (!(event.target instanceof Element) || !event.target.closest('a[href]')) return;
  if (!window.confirm('Leave this workout? Your unsaved result input is retained in this tab.')) {
    event.preventDefault();
    event.stopImmediatePropagation();
  }
}
function useDraftNavigationGuard(hasDraft: boolean) {
  useEffect(() => {
    if (!hasDraft) return;
    guardedDrafts++;
    if (guardedDrafts === 1) {
      window.addEventListener('beforeunload', beforeUnload);
      document.addEventListener('click', confirmNavigation, true);
    }
    return () => {
      guardedDrafts--;
      if (!guardedDrafts) {
        window.removeEventListener('beforeunload', beforeUnload);
        document.removeEventListener('click', confirmNavigation, true);
      }
    };
  }, [hasDraft]);
}

const formSchema = z.object({ reps: z.string(), basis: z.enum(['total', 'perSide', 'alternating']),
  load: z.string(), kind: z.enum(['unspecified', 'bodyweight', 'externalLoad', 'addedLoad', 'assistance']),
  unit: z.enum(['', 'kg', 'lb']), zeroMeaning: z.enum(['validZero', 'notAllowed']).optional(), convention: z.enum(['barbellTotal', 'perImplement', 'machineDisplayed', 'machinePlatesPerArm', 'machineAddedPlatesTotal', 'smithPlatesTotal']),
  rir: z.string(), rirSource: performedResult.shape.rirSource, reason: z.string() }).strict();
type Form = z.infer<typeof formSchema>;
const draftSchema = z.object({ assignment: assignmentBinding.optional(), form: formSchema, base: savedSetResult.nullable(), pending: z.union([resultMutationCommand, skipSetCommand]).nullable(), skipActionId: z.string().uuid().optional(), conflict: z.boolean(), carriedMeasurement: performedResult.shape.measurement.optional() }).strict();
type Draft = z.infer<typeof draftSchema>;
// Only false releases the finish/discard guard. Unmounted or restoring rows stay blocked.
export type SetInputState = false | 'checking' | 'unreadable' | 'draft' | 'saving' | 'unconfirmed' | 'conflict';

function draftState(draft: Draft | null): SetInputState {
  if (!draft) return false;
  if (draft.pending) return 'unconfirmed';
  return draft.conflict ? 'conflict' : 'draft';
}
function formFor(r?: PerformedResult | null): Form {
  const m = r?.measurement ?? r?.loggingOptions;
  return { reps: r?.reps?.value.toString() ?? '', basis: r?.reps?.basis ?? 'total',
    load: r?.measurement && 'value' in r.measurement ? pounds(r.measurement.value, r.measurement.unit) : '', kind: m?.kind ?? 'unspecified',
    unit: 'lb', zeroMeaning: m?.kind === 'externalLoad' ? m.zeroMeaning : 'validZero', convention: m?.kind === 'externalLoad' ? m.convention : 'barbellTotal',
    rir: r?.rir ?? '', ...(r?.rirSource ? { rirSource: r.rirSource } : {}), reason: '' };
}
function parseForm(f: Form, retainedMeasurement?: PerformedResult['measurement']) {
  if (f.reps !== '' && !/^(0|[1-9][0-9]*)$/.test(f.reps)) throw new Error('Use a whole number of reps, including zero.');
  const measurement = retainedMeasurement !== undefined ? retainedMeasurement : f.kind === 'unspecified' || (f.kind !== 'bodyweight' && f.load === '') ? null : f.kind === 'bodyweight' ? { kind: f.kind, convention: 'bodyweightOnly' } :
    { kind: f.kind, value: f.load, unit: f.unit,
      convention: f.kind === 'externalLoad' ? f.convention : f.kind === 'addedLoad' ? 'addedExternal' : 'displayedAssistance',
      zeroMeaning: f.kind === 'externalLoad' ? (f.zeroMeaning ?? 'validZero') : f.kind === 'addedLoad' ? 'noAddedLoad' : 'noAssistance' };
  const loggingOptions = !measurement && !['unspecified', 'bodyweight'].includes(f.kind) ? {
    kind: f.kind, convention: f.kind === 'externalLoad' ? f.convention : f.kind === 'addedLoad' ? 'addedExternal' : 'displayedAssistance',
    zeroMeaning: f.kind === 'externalLoad' ? f.zeroMeaning ?? 'validZero' : f.kind === 'addedLoad' ? 'noAddedLoad' : 'noAssistance',
  } : undefined;
  return performedResult.parse({ reps: f.reps === '' ? null : { value: Number(f.reps), basis: f.basis }, measurement, rir: f.rir || null, ...(f.rir && f.rirSource ? { rirSource: f.rirSource } : {}), ...(loggingOptions ? { loggingOptions } : {}) });
}
export function resultLabel(r: PerformedResult | null) {
  if (!r) return 'Cleared as erroneous · no current performed result';
  return `${loadLabel(r.measurement)} × ${r.reps ? `${r.reps.value}${r.reps.basis === 'perSide' ? ' per side' : r.reps.basis === 'alternating' ? ' alternating' : ''}` : 'reps unspecified'} · ${r.rir === null ? 'RIR unspecified' : `${r.rir} RIR${r.rirSource === 'reported' ? '' : ' (unconfirmed)'}`}`;
}
type PilotControls = {
  recover?: () => void;
  goal: import('./WorkoutCoach').WorkingGoal;
  step: number; extra: boolean; openTimer: () => void;
  later?: () => void; add: () => void;
  notice: HTMLElement | null; undo: () => void; onClear: (event: string) => void;
};

export function SetResultRow({ pilot, previous, setCount, restSeconds, opening, rack = defaultRack, onRack, optionsMount, sessionAdded = false, assignment, accountId, ownershipEpoch, executionId, targetId, number, saved, refresh, readOnly = false, locked = false, onInputState, historical = false, history = [], finishVersion, retainedOnly = false, prescription, exercise, active = true, activePanel = false, onSubmission, preceding, onRest, onRecorded, firstSetLoad, rememberedOptions, skipped, refreshExecution, onReturn }: {
  pilot?: PilotControls;
  optionsMount?: HTMLElement | null;
  sessionAdded?: boolean;
  assignment?: AssignmentBinding;
  skipped?: SetSkip; refreshExecution?: () => Promise<ExecutionRead>; onReturn?: () => void;
  previous?: PerformedResult; setCount?: number; restSeconds?: number;
  active?: boolean; activePanel?: boolean;
  opening?: string; rack?: Rack; onRack?: (rack: Rack) => void;
  preceding?: SavedSetResult[];
  firstSetLoad?: SavedSetResult;
  rememberedOptions?: SavedSetResult;
  onRest?: (actionId: string, startedAt: number, seconds: number) => void;
  onRecorded?: (record: SavedSetResult) => void;
  onSubmission?: () => (results: SavedSetResult[], skips?: SetSkip[]) => void;
  prescription?: DraftDocument['occurrences'][number]['positions'][number]['targets'][number];
  exercise?: DraftDocument['occurrences'][number]['positions'][number]['exercise'];
  accountId: string; ownershipEpoch: number; executionId: string; targetId: string; number: number;
  retainedOnly?: boolean; historical?: boolean; history?: SavedSetResult[]; finishVersion?: number; readOnly?: boolean; locked?: boolean; onInputState?: (targetId: string, state: SetInputState) => void;
  saved?: SavedSetResult; refresh: () => Promise<SavedSetResult[]>;
}) {
  const [platesOpen, setPlatesOpen] = useState(false);
  const [reopening, setReopening] = useState(false);
  // A confirmed Undo may suggest the previous values again, never a saved result.
  const [undone, setUndone] = useState<{ actionId: string; result: PerformedResult }>();
  const suggestion = pilot && !saved?.result && saved?.actionId === undone?.actionId ? undone?.result : undefined;
  const [clearing, setClearing] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [recovery, setRecovery] = useState<'checking' | 'ready' | 'unreadable'>('checking');
  const ready = recovery === 'ready';
  const [message, setMessage] = useState(''), [busy, setBusy] = useState(false);
  const [reviewed, setReviewed] = useState<{ latest: SavedSetResult | null } | null>(null);
  const editButton = useRef<HTMLButtonElement>(null);
  const actionBar = useRef<HTMLDivElement>(null);
  const fields = useRef<HTMLDivElement>(null);
  const pilotActive = !!pilot && active;
  useEffect(() => {
    if (!pilotActive) return;
    const viewport = window.visualViewport;
    let pending: number | undefined;
    function revealInput() {
      window.clearTimeout(pending);
      const field = document.activeElement;
      if (!(field instanceof HTMLInputElement) || !fields.current?.contains(field)) return;
      // Let the keyboard finish resizing and panning before correcting any remaining overlap.
      pending = window.setTimeout(() => {
        if (document.activeElement !== field || !fields.current?.contains(field)) return;
        const bounds = field.getBoundingClientRect();
        const top = viewport?.offsetTop ?? 0;
        const height = viewport?.height ?? window.innerHeight;
        // Reserve space for the timer and step buttons when both fit.
        const clearance = height >= bounds.height + 82 + 58;
        const above = bounds.top - top - (clearance ? 82 : 0);
        const below = bounds.bottom - top - height + (clearance ? 58 : 0);
        if (above < -1 || below > 1) {
          window.scrollBy({ top: above < -1 ? above : below, behavior: 'instant' });
        }
      }, 200);
    }
    window.addEventListener('resize', revealInput);
    viewport?.addEventListener('resize', revealInput);
    document.addEventListener('focusin', revealInput);
    return () => {
      window.removeEventListener('resize', revealInput);
      viewport?.removeEventListener('resize', revealInput);
      document.removeEventListener('focusin', revealInput);
      window.clearTimeout(pending);
    };
  }, [pilotActive]);
  useEffect(() => {
    if (!activePanel || !active) return;
    const viewport = window.visualViewport;
    const update = () => actionBar.current?.style.setProperty('--keyboard-inset', `${Math.max(0, window.innerHeight - (viewport?.height ?? window.innerHeight) - (viewport?.offsetTop ?? 0))}px`);
    update(); viewport?.addEventListener('resize', update); viewport?.addEventListener('scroll', update);
    return () => { viewport?.removeEventListener('resize', update); viewport?.removeEventListener('scroll', update); };
  }, [activePanel, active]);
  const currentDraft = useRef<Draft | null>(null), alive = useRef(false), flight = useRef(false);
  const key = `${historical ? 'trainer2-historical-result' : 'trainer2-result'}:${accountId}:${executionId}:${targetId}`;
  const suggestionKey = key + ':suggestion';
  const binding = (r: { executionId: string; targetId: string }) => r.executionId === executionId && r.targetId === targetId;
  const retainedRaw = useRef<string | null>(null);
  function store(next: Draft | null) {
    try {
      const raw = next ? canonicalJson(next) : null;
      if (!replaceResultDraft(key, retainedRaw.current, raw)) {
        setMessage('This set changed in another tab. Reload to review the retained entry before saving.');
        setRecovery('unreadable');
        return false;
      }
      retainedRaw.current = raw;
    }
    catch { setMessage('Browser storage is unavailable. Keep this page open; saving is disabled until storage works.'); return false; }
    currentDraft.current = next; setDraft(next); onInputState?.(targetId, draftState(next)); return true;
  }
  useEffect(() => {
    alive.current = true;
    try {
      const raw = readResultDraft(key);
      retainedRaw.current = raw;
      if (raw !== null) {
        const restored = draftSchema.parse(JSON.parse(raw));
        if ((restored.base && !binding(restored.base)) || (restored.pending &&
          (!binding(restored.pending.target) || restored.pending.originatingAccountId !== accountId || restored.pending.ownershipEpoch !== ownershipEpoch))) throw new Error('Invalid draft');
        if (restored.form.unit !== 'lb') restored.form = { ...restored.form, load: restored.form.unit === 'kg' && restored.form.load !== '' ? pounds(restored.form.load, 'kg') : restored.form.load, unit: 'lb' };
        if (restored.base?.result && !restored.base.result.measurement && !restored.pending && !restored.conflict &&
          saved?.version === restored.base.version && canonicalJson(restored.form) === canonicalJson(formFor(restored.base.result))) {
          restored.form = initialForm();
        }
        currentDraft.current = restored; setDraft(restored);
      }
      // Convenience snapshots are not user drafts; derive suggestions from the current read.
      sessionStorage.removeItem(suggestionKey);
      if (currentDraft.current && assignment && (currentDraft.current.assignment ? canonicalJson(currentDraft.current.assignment) !== canonicalJson(assignment) : assignment.version !== 0)) {
        store({ ...currentDraft.current, conflict: true }); setMessage('Exercise changed on another device—review before logging. Your input is retained.');
      }
      setRecovery('ready');
    } catch {
      setRecovery('unreadable');
      setMessage('The retained result request could not be read. Keep this page open and recover browser storage before saving.');
    }
    // A legacy tab or a manual storage change can bypass the workout lock.
    const changed = (event: StorageEvent) => {
      if ((event.key === key || event.key === null) && event.storageArea === localStorage &&
          localStorage.getItem(key) !== retainedRaw.current) setRecovery('unreadable');
    };
    window.addEventListener('storage', changed);
    return () => { alive.current = false; window.removeEventListener('storage', changed); };
    // Execution and target identity key this row for its lifetime.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useDraftNavigationGuard(!!draft);
  const inputState = recovery !== 'ready' ? recovery
    : busy && draft?.pending ? 'saving' : draftState(draft);
  useEffect(() => { onInputState?.(targetId, inputState); }, [inputState, targetId, onInputState]);
  function cancel() { if (store(null)) { setMessage(''); setTimeout(() => editButton.current?.focus(), 0); } }
  function initialForm(): Form {
    if (suggestion) return formFor(suggestion);
    const f = formFor(saved?.result);
    if (exercise?.kind === 'catalogSnapshot' && exercise.catalogFacts && !saved?.result?.reps) f.basis = exercise.repBasis;
    if (saved?.result?.measurement || saved?.result?.loggingOptions) return f;
    if (!saved) f.basis = prescription?.reps.basis ?? 'total';
    const m = prescription?.measurement;
    if (m) { f.kind = m.kind; if ('value' in m && (number === 1 || sessionAdded) && !saved) f.load = pounds(m.value, m.unit); if (m.kind === 'externalLoad') { f.convention = m.convention; f.zeroMeaning = m.zeroMeaning; } }
    else if (exercise?.kind === 'catalogSnapshot') {
      f.kind = exercise.loadKind;
      f.zeroMeaning = exercise.catalogFacts?.externalZeroMeaning ?? 'validZero';
      if (['barbellTotal', 'perImplement', 'machineDisplayed', 'machinePlatesPerArm', 'machineAddedPlatesTotal', 'smithPlatesTotal'].includes(exercise.convention)) f.convention = exercise.convention as Form['convention'];
    }
    if (saved) return f;
    const remembered = rememberedOptions?.result ?? preceding?.find(r => r.result)?.result;
    if (remembered && prescription && exercise && compatibleSetOptions(remembered, prescription, exercise)) {
      const options = formFor(remembered);
      if (remembered.reps) f.basis = options.basis;
      // Legacy missing actual fields do not replace reviewed catalog defaults.
      if (remembered.measurement || remembered.loggingOptions || exercise.kind === 'authoredDescription') {
        f.kind = options.kind; f.convention = options.convention; f.zeroMeaning = options.zeroMeaning;
      }
    }
    f.reps = prescription && prescription.reps.min === prescription.reps.max ? String(prescription.reps.min) : '';
    // Prefill current intent only for an unresolved set; saved results and drafts own actuals.
    f.rir = prescription?.rir ?? '';
    if (f.rir) f.rirSource = 'inherited';
    if ((number === 1 || (sessionAdded && exercise?.kind === 'catalogSnapshot')) && !m && prescription && exercise && firstSetLoad?.result?.measurement &&
      compatibleStartingLoad(firstSetLoad.result.measurement, prescription, exercise, remembered?.measurement ?? remembered?.loggingOptions) && firstSetLoad.result.measurement.kind === f.kind &&
      (!firstSetLoad.result.reps || firstSetLoad.result.reps.basis === f.basis || exercise.kind === 'catalogSnapshot') &&
      (firstSetLoad.result.measurement.kind !== 'externalLoad' || (firstSetLoad.result.measurement.convention === f.convention && firstSetLoad.result.measurement.zeroMeaning === f.zeroMeaning))) f.load = startingPounds(firstSetLoad.result.measurement) ?? '';
    // Nearest recorded target in this position's saved order, never another exercise or an older compatible fallback.
    const candidate = preceding?.find(r => r.result), value = candidate?.result;
    const prior = value && (!value.reps || value.reps.basis === f.basis) &&
      (!value.measurement || (prescription && exercise && compatibleSetOptions(value, prescription, exercise) && value.measurement.kind === f.kind && (value.measurement.kind !== 'externalLoad' || (value.measurement.convention === f.convention && value.measurement.zeroMeaning === f.zeroMeaning)))) ? candidate : undefined;
    if (prior?.result) {
      const p = formFor(prior.result);
      f.reps = p.reps; f.load = p.load;
      if (!prior.result.measurement && f.kind === 'bodyweight') f.kind = 'unspecified';
    }
    const goal = pilot?.goal;
    const index = goal?.targetIds.indexOf(targetId) ?? -1;
    const reps = goal?.reps?.[index];
    if (reps && !skipped && !sessionAdded && !opening && prescription && exercise &&
      prescription.reps.basis === f.basis && reps >= prescription.reps.min && reps <= prescription.reps.max) {
      const load = goal?.load;
      if (load && 'value' in load && load.unit === 'lb' && load.kind === f.kind &&
        (load.kind !== 'externalLoad' || (load.convention === f.convention && load.zeroMeaning === f.zeroMeaning)) &&
        (!f.load || Number(f.load) === Number(load.value))) {
        f.load = String(load.value);
        f.reps = String(reps);
      } else if (f.kind === 'bodyweight' && !load) f.reps = String(reps);
    }
    return f;
  }
  function initialDraft(): Draft {
    const form = initialForm(), prior = preceding?.find(r => r.result)?.result;
    // An explicit prescription is exact intent, not a rounded history suggestion.
    // Reuse unchanged-measurement preservation after converting its display to lb.
    const history = firstSetLoad?.result?.measurement;
    const reference = !saved && !prescription?.measurement && (number === 1 || sessionAdded) &&
      history && 'value' in history && form.load === startingPounds(history) ? history : undefined;
    const carriedMeasurement = suggestion?.measurement ?? (!saved && prior?.measurement && prescription && exercise &&
      (!prior.reps || prior.reps.basis === form.basis) && compatibleSetOptions(prior, prescription, exercise) && prior.measurement.kind === form.kind && (prior.measurement.kind !== 'externalLoad' || (prior.measurement.convention === form.convention && prior.measurement.zeroMeaning === form.zeroMeaning))
      ? prior.measurement : !saved && (number === 1 || sessionAdded)
        ? prescription?.measurement ?? reference : undefined);
    return { ...(assignment ? { assignment } : {}), form, ...(skipped ? { skipActionId: skipped.actionId } : {}), base: saved ?? null, pending: null, conflict: false, ...(carriedMeasurement ? { carriedMeasurement } : {}) };
  }
  function begin() { if (store(initialDraft())) setMessage(''); }
  function change(field: keyof Form, value: string) {
    const d = currentDraft.current ?? initialDraft(); if (d.pending || busy || readOnly || locked || !ready) return;
    const changingSuggestedSetup = exercise?.kind === 'authoredDescription' && suggestedLoad !== null &&
      d.form.load === suggestedLoad && d.form[field] !== value &&
      (field === 'kind' || field === 'convention' || field === 'zeroMeaning' || field === 'basis');
    const form = { ...d.form };
    if (field === 'rir') {
      if (value) form.rirSource = 'reported';
      else delete form.rirSource;
    }
    if (store({ ...d, form: { ...form, ...(changingSuggestedSetup ? { load: '' } : {}), [field]: value } })) setMessage('');
  }
  async function submitSkip(command: SkipSetCommand) {
    if (flight.current || !currentDraft.current || !refreshExecution) return;
    if (!store({ ...currentDraft.current, pending: command })) return;
    flight.current = true; setBusy(true); setMessage('Saving skip…');
    const confirmed = onSubmission?.();
    try {
      const response = await fetch('/api/trainer2/executions/skip-set', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: canonicalJson(command) });
      if (response.status === 401) {
        if (alive.current) setMessage('Sign in to the same account, reopen this workout and retry the retained skip.');
        return;
      }
      const { outcome } = skipSetResponse.parse(await response.json());
      if (!alive.current) return;
      if (outcome.actionId !== command.actionId || (outcome.status === 'Accepted' && (!response.ok || !binding(outcome.result)))) throw new Error('Unbound skip');
      if (outcome.status !== 'Accepted') {
        store({ ...currentDraft.current!, pending: null, conflict: true });
        setMessage('Skip was not accepted. Review the latest result. Your input is retained.'); return;
      }
      const value = await refreshExecution();
      if (!alive.current) return;
      if (!value.skips?.some(s => s.targetId === targetId && s.actionId === command.actionId)) throw new Error('Unconfirmed skip');
      if (store(null)) {
        setMessage('Set skipped'); setReopening(false);
        if (value.lifecycle === 'Open' && !value.results.some(r => r.targetId === targetId)) confirmed?.(value.results, value.skips);
      }
    } catch { if (alive.current) setMessage('Skip could not be confirmed. Retry with the original request.'); }
    finally { flight.current = false; if (alive.current) setBusy(false); }
  }
  function skip() {
    if (saved || skipped || flight.current || locked || readOnly || !ready || currentDraft.current?.pending) return;
    if (currentDraft.current && !window.confirm('Skip this set and discard its edited input?')) return;
    if (!currentDraft.current && !store(initialDraft())) return;
    void submitSkip(skipSetCommand.parse({ schemaVersion: 1, actionId: crypto.randomUUID(), deviceId: crypto.randomUUID(),
      originatingAccountId: accountId, ownershipEpoch, dependsOn: [], commandType: 'SkipSet', target: { executionId, targetId },
      expected: { resultVersion: 0, skipActionId: null, ...(currentDraft.current?.assignment ? { assignment: currentDraft.current.assignment } : {}) }, intent: {} }));
  }
  async function submit(command: SetResultCommand | SkipSetCommand) {
    if (command.commandType === 'SkipSet') return submitSkip(command);
    if (flight.current || !currentDraft.current || (readOnly && !currentDraft.current.pending)) return;
    const start = command.commandType === 'RecordSetResult' && !currentDraft.current.pending;
    const startedAt = Date.now();
    if (!store({ ...currentDraft.current, pending: command })) return;
    if (start && restSeconds !== undefined) onRest?.(command.actionId, startedAt, restSeconds);
    flight.current = true; setBusy(true); setMessage('Saving…');
    const confirmed = onSubmission?.();
    try {
      const response = await fetchWithRecovery(command.commandType === 'CorrectHistoricalSetResult' ? '/api/trainer2/executions/corrections' : '/api/trainer2/executions/results', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: canonicalJson(command) }, () => alive.current);
      if (response.status === 401) {
        if (alive.current) setMessage('Sign in to the same account, reopen this workout and retry the retained save.');
        return;
      }
      const { outcome } = setResultResponse.parse(await response.json());
      if (!alive.current) return;
      if (outcome.actionId !== command.actionId || outcome.commandType !== command.commandType ||
        (outcome.status === 'Accepted' && (!response.ok || !binding(outcome.result) || outcome.result.version !== command.expected.resultVersion + 1 ||
          (command.commandType !== 'RecordSetResult' && outcome.result.performedSetId !== command.expected.performedSetId)))) throw new Error('Unbound outcome');
      if (outcome.status !== 'Accepted') {
        store({ ...currentDraft.current!, pending: null, conflict: true });
        setMessage('Result changed elsewhere. Review the latest value. Your input is retained.'); return;
      }
      // Acceptance can be historical. Only a fresh authoritative read updates the display.
      const results = await refresh();
      if (!alive.current) return;
      const latest = results.find(r => r.targetId === targetId);
      if (!latest || latest.version < outcome.result.version || latest.performedSetId !== outcome.result.performedSetId) throw new Error('Unconfirmed read');
      if (store(null)) {
        sessionStorage.removeItem(suggestionKey); setClearing(false);
        setMessage('Saved');
        if (command.commandType === 'RecordSetResult' && latest.version === 1 && latest.actionId === command.actionId) onRecorded?.(latest);
        const current = latest.actionId === command.actionId && latest.version === outcome.result.version;
        if (pilot && current && saved?.result && !latest.result && !command.intent.result) {
          pilot.onClear(saved.actionId);
          if (command.commandType === 'CorrectSetResult' && command.intent.reason === 'Accidental set entry') setUndone({ actionId: latest.actionId, result: saved.result });
        }
        const reentered = pilot && current && saved && !saved.result && command.commandType === 'CorrectSetResult';
        if ((command.commandType === 'RecordSetResult' || reentered) && command.intent.result && latest.result && latest.version === outcome.result.version) confirmed?.(results);
      }
    } catch { if (alive.current) setMessage('Save could not be confirmed. Check again with the original request.'); }
    finally { flight.current = false; if (alive.current) setBusy(false); }
  }
  function save(clear = false) {
    const d = currentDraft.current; if (!d || d.pending || d.conflict || busy || readOnly || locked) return;
    if (historical && (!d.base?.result || clear)) return;
    try {
      const envelope = { schemaVersion: 1, actionId: crypto.randomUUID(), deviceId: crypto.randomUUID(), originatingAccountId: accountId,
        ownershipEpoch, dependsOn: [], target: { executionId, targetId } };
      // Validate the intended original measurement, not its lossy lb display.
      // This also handles valid kg values whose converted display exceeds lb's input range.
      const retained = d.base?.result ? d.base.result.measurement : d.carriedMeasurement;
      const original = retained !== undefined ? formFor({ reps: null, measurement: retained, rir: null }) : undefined;
      const untouched = original && ['load', 'kind', 'unit', 'convention', 'zeroMeaning'].every(k => d.form[k as keyof Form] === original[k as keyof Form]);
      if (!clear && d.base?.result && saved?.version === d.base.version && canonicalJson(d.form) === canonicalJson(initialForm())) {
        store(null); setMessage('Results are up to date. No values changed.'); return;
      }
      const result = clear ? null : parseForm(d.form, untouched ? retained : undefined);
      if ((!d.base || (pilot && !d.base.result)) && !result?.reps) { setMessage('Enter reps to log a set. Load may be left blank.'); return; }
      if (result && d.base?.result && canonicalJson(result) === canonicalJson(d.base.result)) {
        store(null); setMessage('Results are up to date. No values changed.'); return;
      }
      if (exercise && !compatibleCatalogResult(result, exercise)) throw new Error('Use this exercise’s reviewed rep and load basis.');
      const command = resultMutationCommand.parse(d.base ? { ...envelope, commandType: historical ? 'CorrectHistoricalSetResult' : 'CorrectSetResult',
        expected: { resultVersion: d.base.version, performedSetId: d.base.performedSetId }, intent: { result, ...(clear ? { reason: d.form.reason } : {}) } } :
        { ...envelope, commandType: 'RecordSetResult', expected: { resultVersion: 0, ...(d.assignment ? { assignment: d.assignment } : {}), ...(d.skipActionId ? { skipActionId: d.skipActionId } : {}) }, intent: { result } });
      void submit(command);
    } catch (error) { setMessage(error instanceof z.ZodError ? 'Enter valid actual values (reps 0–1000, nonnegative load, RIR 0–10). Load may be blank.' : String(error)); }
  }
  async function reviewLatest() {
    if (busy) return;
    setBusy(true); setMessage('Checking…');
    try {
      const results = await refresh(); if (!alive.current) return;
      const latest = results.find(r => r.targetId === targetId) ?? null;
      setReviewed({ latest }); setMessage('Review the latest result below. Your original input and expected version are still retained.');
    } catch { if (alive.current) setMessage('Could not refresh the result. Your input is retained.'); }
    finally { if (alive.current) setBusy(false); }
  }
  const disabled = busy || !!draft?.pending || readOnly || locked || !ready;
  // Retain recovery state by identity without rendering inactive forms.
  const notice = pilot?.notice && saved?.result && !draft && !disabled && createPortal(
    <button type="button" onClick={() => {
      if (flight.current || currentDraft.current) return;
      const correction = initialDraft();
      correction.form.reason = 'Accidental set entry';
      if (!store(correction)) return;
      pilot.undo();
      save(true);
    }}>Logged <u>Undo</u></button>, pilot.notice);
  if (!active && pilot?.recover && draft?.pending && !busy) {
    return <button type="button" className={styles.recovery} disabled={locked} onClick={pilot.recover}>
      Review unconfirmed save · {exercise?.name} · Set {number}
    </button>;
  }
  if (recovery === 'unreadable') return <div><p>{exercise?.name} · Set {number} · Confirmed: {resultLabel(saved?.result ?? null)}</p>
    <DraftRecovery storageKey={key} /></div>;
  if (!active || (retainedOnly && !draft)) return notice || null;
  const compact = (!skipped || !!saved || reopening || !!draft) && !historical && !readOnly && !!prescription && (activePanel || !saved);
  const f = draft?.form ?? (compact ? initialForm() : undefined);
  const historyLoad = firstSetLoad?.result?.measurement;
  const remembered = rememberedOptions?.result ?? preceding?.find(r => r.result)?.result;
  const last = previous?.reps && previous.measurement && f && prescription && exercise && !sessionAdded &&
    previous.reps.basis === f.basis && compatibleSetOptions(previous, prescription, exercise) &&
    previous.measurement.kind === f.kind &&
    (previous.measurement.kind !== 'externalLoad' || (previous.measurement.convention === f.convention &&
      previous.measurement.zeroMeaning === f.zeroMeaning)) ? formFor(previous) : null;
  const suggestedLoad = activePanel && !historical && !readOnly && !saved && number === 1 &&
    prescription && !prescription.measurement && exercise && f && historyLoad &&
    'value' in historyLoad && compatibleStartingLoad(historyLoad, prescription, exercise, remembered?.measurement ?? remembered?.loggingOptions) &&
    compatibleCatalogResult(firstSetLoad?.result, exercise) && f.kind === historyLoad.kind &&
    (!firstSetLoad?.result?.reps || firstSetLoad.result.reps.basis === f.basis) &&
    (historyLoad.kind !== 'externalLoad' ||
      (historyLoad.convention === f.convention && historyLoad.zeroMeaning === f.zeroMeaning))
    ? startingPounds(historyLoad) : null;
  const effortLabel = f?.rirSource === 'reported' ? 'RIR reported' : f?.rirSource === 'inherited' ? 'RIR target' : 'RIR unknown source';
  const summaryId = `log-summary-${executionId}-${targetId}`;
  const hintId = `starting-load-${executionId}-${targetId}`;
  const perSideLabel = exercise?.kind === 'catalogSnapshot' &&
    isSingleArmRecording(exercise.catalogId) ? ' per arm' : ' per side';
  // A corrected historical/custom form may use a different tuple. Its tip must follow that form.
  const loadTip = exercise?.kind === 'catalogSnapshot' && f?.kind === 'externalLoad' ?
    recordingTip({ ...exercise, convention: f.convention, repBasis: f.basis }) : undefined;
  const selectedRirPreset = f?.rir ? String(Number(f.rir)) : '';
  function adjust(field: 'reps' | 'load' | 'rir', delta: number) {
    const value = f?.[field] ?? '';
    if ((value === '' && delta < 0) || (value !== '' && !/^\d+(\.\d+)?$/.test(value))) return;
    change(field, String(Math.min(field === 'reps' ? 1000 : field === 'rir' ? 10 : 999999999, Math.max(0, Math.round((Number(value || 0) + delta) * 1e6) / 1e6))));
  }
  const loadCaption = f && (<p className={fieldLabel}>{f.kind === 'externalLoad' ? f.convention === 'machineAddedPlatesTotal' ? 'Total plates added (lb) · excludes starting resistance' : f.convention === 'machinePlatesPerArm' ? 'Plates added per arm (lb)' : f.convention === 'smithPlatesTotal' ? 'Total plates added (lb) · excludes Smith bar' : f.convention === 'barbellTotal' ? 'Barbell total (lb)' : f.convention === 'perImplement' ? exercise?.kind === 'catalogSnapshot' && exercise.equipment.some(e => /dumbbell/i.test(e)) ? 'Per dumbbell (lb)' : 'Per implement (lb)' : 'Machine weight (lb)' : f.kind === 'addedLoad' ? 'Added load (lb)' : 'Assistance (lb) · more lbs = easier'}{f.kind === 'externalLoad' && f.convention === 'barbellTotal' && <span className={styles.fieldHint}>Include the bar</span>}</p>);
  const input = (field: 'reps' | 'load' | 'rir', label: string) => <label className="grid gap-1 text-sm">{field === 'load' ? 'Weight (lb)' : field === 'reps' ? `Reps${f?.basis === 'perSide' ? perSideLabel : f?.basis === 'alternating' ? ' alternating' : ''}` : activePanel && studioEnabled ? (f?.rirSource === 'reported' ? 'RIR ✓' : f?.rirSource === 'inherited' ? 'RIR target' : 'RIR') : 'Actual RIR (optional)'}<input enterKeyHint={pilot ? 'done' : undefined}
    onClick={() => { if (field === 'rir' && f?.rir && f.rirSource !== 'reported') change('rir', f.rir); }}
    onKeyDown={e => { if (pilot && e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); } }}
    autoFocus={historical && field === 'reps'} onFocus={e => e.currentTarget.select()}
    className={control} aria-required={activePanel && field === 'reps' && !saved || undefined} aria-describedby={!pilot && activePanel && field === 'load' && suggestedLoad !== null ? hintId : undefined} aria-label={`Set ${number} ${label}`} inputMode={field === 'reps' ? 'numeric' : 'decimal'}
    value={f![field]} onChange={e => change(field, e.target.value)} /></label>;
  const weightStep = pilot?.step ?? 1;
  const plateGuide = platesOpen && <PlateGuide weight={f?.load ?? ''} rack={rack}
    onApply={(total,equipment) => { onRack?.(equipment); change('load',String(total)); setPlatesOpen(false); }} />;
  const feedback = busy && draft?.pending ? 'Saving…' : message ||
    (draft?.pending ? 'Save unconfirmed. Retry uses the original request.' : draft ? 'Unsaved local input' : '');
  const inlineDraft = activePanel && studioEnabled && !pilot && draft && !draft.pending && !message;
  const options = (draft || compact) && f ? (<fieldset disabled={disabled} className={styles.setOptions}><details className="text-sm"><summary className="min-h-11 cursor-pointer py-2 text-slate-500"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="m9 3 .7-1h4.6L15 3l.5 2 2 .9 1.9-.6 2.3 4-.9 1.5v2.4l.9 1.5-2.3 4-1.9-.6-2 .9-.5 2-.7 1H9.7L9 21l-.5-2-2-.9-1.9.6-2.3-4 .9-1.5v-2.4l-.9-1.5 2.3-4 1.9.6 2-.9Z"/><circle cx="12" cy="12" r="3"/></svg>Set options</summary>
        <div className="grid grid-cols-2 gap-2">

          <label>Rep basis<select className={control + ' w-full'} disabled={exercise?.kind === 'catalogSnapshot' && !!exercise.catalogFacts} aria-label={`Set ${number} rep basis`} value={f.basis} onChange={e => change('basis', e.target.value)}><option value="total">Total</option><option value="perSide">Per side</option><option value="alternating">Alternating</option></select></label>
          <label>Actual load type<select className={control + ' w-full'} disabled={exercise?.kind === 'catalogSnapshot' && !!exercise.catalogFacts} aria-label={`Set ${number} actual load type`} value={f.kind} onChange={e => change('kind', e.target.value)}><option value="unspecified">Unspecified</option><option value="bodyweight">Bodyweight</option><option value="externalLoad">External load</option><option value="addedLoad">Added load</option><option value="assistance">Assistance</option></select></label>
          {f.kind === 'externalLoad' && <label>Load basis<select className={control + ' w-full'} disabled={exercise?.kind === 'catalogSnapshot' && !!exercise.catalogFacts} aria-label={`Set ${number} load basis`} value={f.convention} onChange={e => change('convention', e.target.value)}><option value="barbellTotal">Barbell total</option><option value="perImplement">Per implement</option><option value="machineDisplayed">Machine displayed</option><option value="machineAddedPlatesTotal">Total machine plates added</option><option value="machinePlatesPerArm">Plates added per arm</option><option value="smithPlatesTotal">Total Smith plates added</option></select></label>}
          {f.kind === 'externalLoad' && <label>Zero load<select className={control + ' w-full'} disabled={exercise?.kind === 'catalogSnapshot' && !!exercise.catalogFacts} aria-label={`Set ${number} zero load meaning`} value={f.zeroMeaning ?? 'validZero'} onChange={e => change('zeroMeaning', e.target.value)}><option value="validZero">Valid zero</option><option value="notAllowed">Zero not allowed</option></select></label>}
        </div>
        {activePanel && saved?.result && !draft?.conflict && <button className={control + ' mt-2'} onClick={() => { if (!currentDraft.current) begin(); if (clearing) save(true); else setClearing(true); }}>{clearing ? 'Confirm clear erroneous result' : 'Clear erroneous result'}</button>}
      </details></fieldset>) : null;
  return <div className={activePanel ? "mt-2" : "mt-3 rounded-lg bg-slate-50 p-3"} role="group" aria-label={`Set ${number} actual result`}>
    {!activePanel && <p className="text-sm font-medium">{saved ? `Saved result: ${resultLabel(saved.result)}` : 'Not recorded'}</p>}
    {historical && history.length > 0 && <details className="mt-2 text-sm"><summary className="min-h-11 cursor-pointer">Result history</summary><ol className="space-y-2">{[...history].sort((a, b) => a.version - b.version).map(r => <li key={r.version}><p>{r.version === 1 ? 'Original record' : 'Correction'} · v{r.version}{r.version === finishVersion ? ' · Acknowledged at finish' : ''}</p><p>{resultLabel(r.result)}</p><p>{r.recordedAt} · {r.reason ?? 'Recorded result'}</p></li>)}</ol></details>}
    {saved?.reason && <p className="text-xs text-slate-600">Correction: {saved.reason}</p>}
    {!compact && !draft && !readOnly && (!historical || !!saved?.result) && <button ref={editButton} className={control} disabled={!ready || locked} onClick={begin}>{historical ? 'Correct result' : saved ? saved.result ? 'Edit result' : 'Re-record result' : 'Enter actual result'}</button>}
    {skipped && !saved && !compact && <div className="py-3"><p className="mb-2 text-sm">Skipped · no performed result</p><button className={control} disabled={locked || readOnly} onClick={() => setReopening(true)}>Log this set</button></div>}
    <p className={feedback && !inlineDraft ? styles.feedback : 'sr-only'} role="status"
      tabIndex={message ? 0 : undefined} aria-live="polite">{feedback}</p>
    {pilot?.recover && draft?.pending && !busy &&
      <button type="button" className={styles.recovery} onClick={() => void submit(draft.pending!)}>Retry save</button>}
    {notice}
    {(draft || compact) && f && <fieldset disabled={disabled} className="mt-2 space-y-3">
      <legend className="sr-only">{draft?.pending ? 'Pending confirmation' : 'Set values'}{draft?.base ? ` · editing v${draft.base.version}` : ''}</legend>
      {activePanel && studioEnabled ? <>
        <div className={styles.setHeading}>
          <strong>{pilot?.extra ? 'Extra set' : 'Set'} {number} of {setCount ?? number}{inlineDraft && <span aria-hidden="true"> · Draft</span>}</strong>
          {f.kind === 'externalLoad' && f.convention === 'barbellTotal' && <>
            <button type="button" className="min-h-11 px-3 underline" aria-expanded={platesOpen} onClick={() => setPlatesOpen(!platesOpen)} aria-label="Plate guide">Plates</button>
            {pilot && platesOpen ? <LoggerSheet title="Plate guide" close={() => setPlatesOpen(false)}>{plateGuide}</LoggerSheet> : plateGuide}
          </>}
          {pilot && restSeconds !== undefined ? <button type="button" aria-label="Rest timer" onClick={pilot.openTimer}>
            ◷ {restSeconds ? Math.floor(restSeconds / 60) + ':' + String(restSeconds % 60).padStart(2,'0') : 'Off'}
          </button> : restSeconds !== undefined && <span>Rest {restSeconds ? Math.floor(restSeconds / 60) + ':' + String(restSeconds % 60).padStart(2,'0') : 'off'}</span>}
        </div>
        {v6Logger && pilot && previous?.reps && !previous.measurement && <p className={styles.lastResult}>
          Last · {previous.reps.value} reps{previous.reps.basis === 'perSide' ? ' per side' : previous.reps.basis === 'alternating' ? ' alternating' : ''} · Weight not recorded
        </p>}
        {last && <div className={styles.repeat}>
          <span>Last · {last.load && last.load + ' × '}{last.reps}{last.rirSource === 'reported' && last.rir !== '' && ' · ' + last.rir + ' RIR'}</span>
          {!saved && !draft && !skipped && <button type="button" className="font-semibold underline" onClick={() => {
            if (disabled || currentDraft.current) return;
            store({ ...initialDraft(), form: { ...f, load: last.load, reps: last.reps }, carriedMeasurement: previous?.measurement });
          }}>Repeat last</button>}
        </div>}
        {!['unspecified', 'bodyweight'].includes(f.kind) &&
          (!pilot || exercise?.kind !== 'catalogSnapshot' || f.kind !== exercise.loadKind || prescription?.measurement ||
            (f.kind === 'externalLoad' && f.convention !== exercise.convention)) && loadCaption}
        <div ref={fields} className={styles.pilotFields}>
          {!['unspecified', 'bodyweight'].includes(f.kind) && <div>
            {input('load','Actual load')}
            <div><button type="button" aria-label={"Decrease load by " + weightStep + " lb"} onClick={() => adjust('load', -weightStep)}>−{pilot && weightStep}</button>
              <button type="button" aria-label={"Increase load by " + weightStep + " lb"} onClick={() => adjust('load', weightStep)}>+{pilot && weightStep}</button></div>
          </div>}
          <div>{input('reps','Actual reps')}
            <div><button type="button" aria-label="Decrease reps" onClick={() => adjust('reps', -1)}>−</button>
              <button type="button" aria-label="Increase reps" onClick={() => adjust('reps', 1)}>+</button></div>
          </div>
          <div>{input('rir','Actual RIR (optional)')}
            <div><button type="button" aria-label="Decrease RIR" onClick={() => adjust('rir', -1)}>−</button>
              <button type="button" aria-label="Increase RIR" onClick={() => adjust('rir', 1)}>+</button></div>
          </div>
        </div>
      </> : activePanel ? <>
        <div><p className={fieldLabel}>Reps{!saved && ' (required)'}{f.basis === 'perSide' ? perSideLabel : f.basis === 'alternating' ? ' alternating' : ''}<span className={styles.fieldHint}>{prescription?.reps.min}–{prescription?.reps.max} reps target</span></p><div className={styles.valueControl}>
          <button type="button" className={stepControl} aria-label="Decrease reps" onClick={() => adjust('reps', -1)}><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M6 12h12" /></svg></button>
          <div className={styles.valueReadout}><input className={fieldControl} aria-label={`Set ${number} Actual reps`} aria-required={!saved} inputMode="numeric" value={f.reps} onFocus={e => e.currentTarget.select()} onChange={e => change('reps', e.target.value)} /><span aria-hidden="true">reps</span></div>
          <button type="button" className={stepControl} aria-label="Increase reps" onClick={() => adjust('reps', 1)}><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M6 12h12M12 6v12" /></svg></button>
        </div></div>
        {!['unspecified', 'bodyweight'].includes(f.kind) ? <div>
          {loadCaption}<div className={styles.valueControl}><button type="button" className={stepControl} aria-label="Decrease load by 1 lb" onClick={() => adjust('load', -1)}><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M6 12h12" /></svg></button><div className={styles.valueReadout}><input className={fieldControl} aria-label={`Set ${number} Actual load`} aria-describedby={`${targetId}-load-unit${suggestedLoad !== null ? ` ${hintId}` : ''}`} inputMode="decimal" value={f.load} onFocus={e => e.currentTarget.select()} onChange={e => change('load', e.target.value)} /><span id={`${targetId}-load-unit`}>lb</span></div><button type="button" className={stepControl} aria-label="Increase load by 1 lb" onClick={() => adjust('load', 1)}><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M6 12h12M12 6v12" /></svg></button></div>
          {suggestedLoad !== null && <p id={hintId} className={styles.startingLoadHint}>Last compatible working load: <strong>{suggestedLoad} lb</strong> <span>· history only</span></p>}
<div className={styles.increments}>{[-10, -5, 5, 10].map(delta => <button type="button" key={delta} className={stepControl} aria-label={(delta < 0 ? 'Decrease' : 'Increase') + ' load by ' + Math.abs(delta) + ' lb'} onClick={() => adjust('load', delta)}>{delta < 0 ? '−' : '+'}{Math.abs(delta)}</button>)}</div><button className="min-h-11 px-1 text-sm underline" type="button" onClick={() => change('load', '')}>Clear weight</button>


        </div> : <p className="text-sm">{f.kind === 'bodyweight' ? 'Bodyweight' : 'Load unspecified · choose a load type in Set options if needed'}</p>}
        <div><p className={fieldLabel}>RIR (optional)</p><div className={styles.rir}>{['0', '1', '2', '3', '4', '5'].map(value => <button type="button" key={value} className={'h-11 min-w-0 rounded-full border text-sm font-semibold ' + (selectedRirPreset === value ? 'border-black bg-black text-white' : 'border-slate-300')} aria-label={value + ' RIR'} aria-pressed={selectedRirPreset === value} onClick={() => change('rir', selectedRirPreset === value && f.rirSource === 'reported' ? '' : value)}>{value}</button>)}</div>{f.rir && !['0', '1', '2', '3', '4', '5'].includes(selectedRirPreset) && <p className={styles.retainedRir}>RIR: {f.rir} · outside picker presets</p>}</div>
      </> : <div className="grid grid-cols-3 gap-2">{!['unspecified', 'bodyweight'].includes(f.kind) && input('load', 'Actual load')}{input('reps', 'Actual reps')}{input('rir', 'Actual RIR (optional)')}</div>}

      {clearing && !historical && <label className="grid gap-1 text-sm">Reason for clearing<input className={control} aria-label={`Set ${number} correction reason`} maxLength={200} value={f.reason} onChange={e => change('reason', e.target.value)} /></label>}

      {loadTip && <p className="text-sm text-slate-600">{loadTip}</p>}
      <div ref={actionBar} className={activePanel ? styles.actions : 'flex flex-wrap gap-2'}>
      {draft?.conflict ? <><button className={control} onClick={() => void reviewLatest()}>Review latest result</button>{reviewed && <div><p>Latest: {resultLabel(reviewed.latest?.result ?? null)}</p><button className={control} onClick={() => { store({ ...draft, ...(assignment ? { assignment } : {}), base: reviewed.latest, conflict: false }); setReviewed(null); setMessage('Input retained. Save only if this is your intended correction.'); }}>{draft.assignment && assignment && canonicalJson(draft.assignment) !== canonicalJson(assignment) ? `Use ${exercise?.name ?? "this exercise"} for my retained input` : "Use latest result for my correction"}</button></div>}</> : <button aria-describedby={activePanel && studioEnabled && !saved && !draft?.base && !draft?.pending ? summaryId : undefined} className={activePanel ? 'min-h-11 rounded-full bg-black px-5 py-2 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 disabled:opacity-40' : control} disabled={disabled || ((pilot ? !saved?.result : !draft?.base && !saved) && f.reps === '')} onClick={() => { if (!currentDraft.current) begin(); save(); }}>{busy && draft?.pending ? 'Saving…' : (draft ? draft.base : saved) ? activePanel ? 'Update set' : 'Save correction' : activePanel && studioEnabled ? <>{pilot && <span aria-hidden="true">✓　</span>}Log set<span aria-hidden="true"> {number}{f.reps && <small className="ml-3 font-medium">{f.load && f.load + ' × '}{f.reps}{f.rir !== '' && ' · ' + f.rir + ' ' + effortLabel}</small>}</span>
        <span hidden id={summaryId}>{'Set ' + number + '. '}{f.reps && (f.load ? f.load + ' lb for ' : '') + f.reps + ' reps.'}{f.rir !== '' && ' ' + f.rir + ' ' + effortLabel + '.'}</span></> : activePanel ? 'Log set' : 'Record set'}</button>}
      {pilot && !draft?.pending && !draft?.conflict && <>
        {draft ? <button type="button" onClick={cancel}>Discard draft</button> :
          !saved && !skipped && <button type="button" onClick={skip}>Skip set</button>}
        {!saved && pilot.later && <button type="button" onClick={pilot.later}>Do later</button>}
        <button type="button" onClick={pilot.add}>+ Add set</button>
      </>}
      {activePanel && (!pilot || saved) && (saved ? <button className="min-h-11 rounded-full border border-slate-300 px-3 text-sm font-medium" onClick={onReturn}>Return to active set</button> : !skipped && <button className="min-h-11 rounded-full border border-slate-300 px-3 text-sm font-medium" onClick={skip}>Skip set</button>)}
      </div>
      {pilot && opening && !saved && !draft && exercise?.kind === 'catalogSnapshot' && f.kind === exercise.loadKind &&
        (f.kind !== 'externalLoad' || f.convention === exercise.convention) &&
        <button type="button" onClick={() => change('load', opening)}>Use chosen {opening} lb</button>}
      {!pilot && activePanel && studioEnabled && <>
        {f.rir && !['0', '1', '2', '3', '4', '5'].includes(selectedRirPreset) && <p className={styles.retainedRir}>RIR: {f.rir} · outside picker presets</p>}
        <div className={styles.rir} aria-label="RIR presets">{['0','1','2','3','4','5'].map(value =>
          <button type="button" key={value} aria-label={value + ' RIR'} aria-pressed={selectedRirPreset === value}
            onClick={() => change('rir', selectedRirPreset === value && f.rirSource === 'reported' ? '' : value)}>{value}</button>)}</div>
        {f.kind === 'bodyweight' ? <p>Bodyweight</p> : f.kind === 'unspecified' ? <p>Load unspecified · choose a load type in Set options if needed</p> : <>
          {opening && !saved && !draft && exercise?.kind === 'catalogSnapshot' && f.kind === exercise.loadKind &&
            (f.kind !== 'externalLoad' || f.convention === exercise.convention) &&
            <button className="min-h-11 underline" type="button" onClick={() => change('load', opening)}>Use chosen {opening} lb</button>}
          {suggestedLoad !== null && <p id={hintId} className={styles.startingLoadHint}>Last compatible working load: <strong>{suggestedLoad} lb</strong> <span>· history only</span></p>}
          <div className={styles.increments}>{[-10,-5,5,10].map(delta => <button type="button" key={delta} className={stepControl} aria-label={(delta < 0 ? 'Decrease' : 'Increase') + ' load by ' + Math.abs(delta) + ' lb'} onClick={() => adjust('load',delta)}>{delta < 0 ? '−' : '+'}{Math.abs(delta)}</button>)}</div>
          <button className="min-h-11 px-1 text-sm underline" type="button" onClick={() => change('load','')}>Clear weight</button>

        </>}
      </>}
      {!activePanel && !historical && draft?.base?.result && !draft.conflict && <button className={control} onClick={() => { if (clearing) save(true); else setClearing(true); }}>{clearing ? 'Confirm clear erroneous result' : 'Clear erroneous result'}</button>}
      {draft && !activePanel && <button className={control} onClick={cancel}>Cancel</button>}

    </fieldset>}
    {activePanel && optionsMount ? createPortal(options, optionsMount) : options}
    {readOnly && draft && <p>This workout attempt is closed. Retained input cannot change it.</p>}
    {readOnly && draft && !draft.pending && <button className={control} onClick={() => store(null)}>Discard retained input</button>}
    {!pilot?.recover && draft?.pending && !busy && <button className={control + ' mt-2'} onClick={() => void submit(draft.pending!)}>Retry save</button>}

  </div>;
}
