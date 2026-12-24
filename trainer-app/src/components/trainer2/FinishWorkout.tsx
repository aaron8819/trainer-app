'use client';
import { CommandRecovery } from './DraftRecovery';
import { readResultDraft } from './result-storage';
import { LoggerSheet } from './LoggerSheet';
import { pilotLogger, v6Shell } from './studio';
import { useContext, useEffect, useRef, useState } from 'react';
import type { ExecutionRead } from '@/lib/trainer2-contracts/execution';
import { finishExecutionCommand, finishResponse, reviewedResults, unrecordedTargets, type FinishExecutionCommand } from '@/lib/trainer2-contracts/workout-finish';
import { canonicalJson } from '@/lib/trainer2-contracts/canonical-json';
import styles from './Logger.module.css';
import { control } from './DraftEditor';
import { fetchWithRecovery } from './request-recovery';

export const finishFormId = (executionId: string) => `trainer2-finish-form-${executionId}`;
export const finishHelpId = (executionId: string) => `trainer2-finish-help-${executionId}`;

export function FinishWorkout({ execution, ownershipEpoch, blocked, refresh, checkResults, onLock, onFinished }: {
  execution: ExecutionRead; ownershipEpoch: number; blocked: boolean;
  onFinished?: () => void; checkResults?: () => Promise<unknown>; refresh: () => Promise<unknown>; onLock: (locked: boolean) => void;
}) {
  const [review, setReview] = useState<ExecutionRead | null>(null), [pending, setPending] = useState<FinishExecutionCommand | null>(null);
  const [needsCheck, setNeedsCheck] = useState(false);
  const [message, setMessage] = useState(''), [busy, setBusy] = useState(false), [ready, setReady] = useState(false);
  const alive = useRef(false), flight = useRef(false), leaving = useRef(false);
  const confirmation = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!review || pilotLogger) return;
    confirmation.current?.focus({ preventScroll: true });
    confirmation.current?.scrollIntoView?.({ block: 'nearest', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  }, [review]);
  const accountId = execution.initial.accountId, executionId = execution.executionId;
  const recover = useContext(CommandRecovery);
  const key = `trainer2-finish:${accountId}:${executionId}`;
  useEffect(() => {
    alive.current = true;
    try {
      const raw = readResultDraft(key);
      if (raw !== null) {
        const command = finishExecutionCommand.parse(JSON.parse(raw));
        if (command.originatingAccountId !== accountId || command.target.executionId !== executionId) throw new Error('Wrong finish');
        setPending(command); onLock(true); setMessage('Finish could not be confirmed. Check finish again to recover the original request.');
      }
      setReady(true);
    } catch {
      recover?.({ storageKey: key, request: 'finish request' });
      setMessage('The retained finish request could not be read. Recover browser storage before finishing.');
    }
    return () => { alive.current = false; };
    // This component is keyed by account and execution.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  async function submit(command: FinishExecutionCommand) {
    if (flight.current) return;
    try { localStorage.setItem(key, canonicalJson(command)); }
    catch { setMessage('Browser storage is unavailable. Keep this page open and try again.'); return; }
    flight.current = true; setBusy(true); setPending(command); onLock(true);
    try {
      const response = await fetchWithRecovery('/api/trainer2/executions/finish', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: canonicalJson(command) }, () => alive.current);
      const { outcome } = finishResponse.parse(await response.json());
      if (!alive.current) return;
      if (outcome.actionId !== command.actionId || (outcome.status === 'Accepted' && (!response.ok ||
        outcome.result.executionId !== executionId || outcome.result.planId !== execution.initial.planId ||
        outcome.result.occurrenceId !== execution.initial.occurrence.id))) throw new Error('Unbound finish');
      if (outcome.status === 'Accepted') {
        // A replay is historical. Load authoritative completion before clearing delivery state.
        await refresh(); if (!alive.current) return;
        localStorage.removeItem(key);
        if (onFinished) { leaving.current = true; onFinished(); return; }
        setPending(null); setReview(null); onLock(false); setMessage('Workout finished.');
      } else {
        localStorage.removeItem(key); setPending(null); setReview(null); onLock(false);
        setNeedsCheck(true); setMessage('Finish was not accepted. Reload saved results, review them, then choose Finish workout again. Your input is retained.');
      }
    } catch { if (alive.current) setMessage('Finish could not be confirmed. Check finish again with the original request.'); }
    finally { flight.current = false; if (alive.current && !leaving.current) setBusy(false); }
  }
  function begin() {
    if (blocked || !ready || pending || busy || execution.lifecycle !== 'Open') return;
    if (!pilotLogger && unrecordedTargets(execution).every(t => t.skipped)) {
      setMessage('');
      finish(execution);
      return;
    }
    // Snapshot stays fixed through refresh, including same-value newer versions.
    setReview(execution); onLock(true); setMessage('');
  }
  function finish(snapshot: ExecutionRead) {
    void submit({ schemaVersion: 1, actionId: crypto.randomUUID(), deviceId: crypto.randomUUID(), originatingAccountId: accountId,
      ownershipEpoch, dependsOn: [], commandType: 'FinishExecution', target: { executionId },
      expected: reviewedResults(snapshot), intent: { acknowledgeUnrecorded: unrecordedTargets(snapshot).length > 0 } });
  }
  function confirm() {
    if (!review || blocked || busy) return;
    finish(review);
  }
  function keepWorking() {
    if (busy || pending) return;
    setReview(null);
    onLock(false);
  }
  const unknown = review ? unrecordedTargets(review).filter(t => !t.skipped) : [];
  if (execution.lifecycle !== 'Open' && !pending && !message) return null;
  return <form id={finishFormId(executionId)} onSubmit={e => { e.preventDefault(); begin(); }} className="space-y-3 rounded-xl border border-slate-300 p-4" aria-label="Finish workout">
    {message && <p role="status">{message}</p>}
    {needsCheck && checkResults && <button type="button" className={control} disabled={busy} onClick={async () => {
      setBusy(true); setMessage('Checking…');
      try { await checkResults(); setNeedsCheck(false); setMessage('Results are up to date. Review them before making a new decision.'); }
      catch { setMessage('Could not check saved results. Try again when connected.'); }
      finally { setBusy(false); }
    }}>Review latest values</button>}
    {pending ? <button type="button" className={control} disabled={busy} onClick={() => void submit(pending)}>{busy ? 'Finishing…' : 'Check finish again'}</button> :
      execution.lifecycle === 'Open' && (review ? pilotLogger ?
        <LoggerSheet title="Review workout" close={keepWorking}>
          <strong>{review.initial.occurrence.name}</strong>
          <section>
            {review.results.filter(r => r.result).length} logged · {unrecordedTargets(review).filter(t => t.skipped).length} skipped · {unknown.length} remaining
          </section>
          <p>{unknown.length ? 'Finishing leaves the remaining sets unrecorded. No results will be added.' : 'Your resolved sets are saved.'}</p>
          {message && <p role="alert">{message}</p>}
          <button type="button" data-primary disabled={blocked || busy} onClick={confirm}>{unknown.length ? 'Finish anyway' : v6Shell ? 'Finish & review' : 'Finish & go home'}</button>
          <button type="button" onClick={keepWorking}>Keep working</button>
        </LoggerSheet> : <>
        <p>{unknown.length} {unknown.length === 1 ? 'set is' : 'sets are'} still unresolved.</p>
        <p>{unknown.length ? 'Finish anyway to skip the remaining sets, or keep working. No performed results will be added.' : 'Your resolved sets are saved. Finish to return to Home.'}</p>
        <button type="button" ref={confirmation} className={`${control} ${styles.primary}`} disabled={blocked || busy} onClick={confirm}>{unknown.length ? 'Finish anyway' : v6Shell ? 'Finish & review' : 'Finish & go home'}</button>
        <button type="button" className={control} disabled={busy} onClick={keepWorking}>Keep working</button></> :
        <button type="submit" className="rounded-xl bg-black px-5 py-3 font-semibold text-white"
          aria-describedby={blocked ? finishHelpId(executionId) : undefined}
          disabled={blocked || !ready}>{pilotLogger ? 'Review workout' : 'Finish workout'}</button>)}
  </form>;
}
