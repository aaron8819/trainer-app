'use client';
import { SeriesEditor } from './SeriesEditor';
import { useEffect, useState, useRef } from 'react';
import type { z } from 'zod';
import { amendmentPreview, amendmentResponse, amendPendingExerciseCommand, type AmendPendingExerciseCommand } from '@/lib/trainer2-contracts/plan-exercise-amendment';
import type { NextWorkoutRead } from '@/lib/trainer2-contracts/execution';
import { canonicalJson } from '@/lib/trainer2-contracts/canonical-json';
import { control } from './DraftEditor';
export function PendingExerciseAmendment({ program, next, ownershipEpoch, refresh, onLock }: {
  program?: boolean; next: NextWorkoutRead; ownershipEpoch: number; refresh: () => Promise<NextWorkoutRead>; onLock: (locked: boolean) => void;
}) {
  const [change, setChange] = useState<Extract<AmendPendingExerciseCommand['intent'], { min: number } | { series: unknown }>>();
  const [preview, setPreview] = useState<z.infer<typeof amendmentPreview> | null>(null);
  const [pending, setPending] = useState<AmendPendingExerciseCommand | null>(null);
  const [busy, setBusy] = useState(false), [ready, setReady] = useState(false), [message, setMessage] = useState('');
  const key = `trainer2-amendment:${next.accountId}:${next.planId}`;
  const generation = useRef(0), inFlight = useRef(false);
  useEffect(() => {
    const epoch = ++generation.current; setReady(false); setPending(null); setPreview(null);
    try {
      const stored = sessionStorage.getItem(key);
      if (stored) {
        const value = amendPendingExerciseCommand.parse(JSON.parse(stored));
        if (value.originatingAccountId !== next.accountId || value.target.planId !== next.planId) throw new Error('Wrong account');
        setPending(value); setMessage('An exercise update needs confirmation. Check the original request before continuing.');
      }
      setReady(true);
    } catch { setMessage('Stored update could not be recovered. Keep this tab open and reload before editing.'); }
    return () => { generation.current = epoch + 1; };
  }, [key, next.accountId, next.planId]);
  useEffect(() => { onLock(!ready || busy || !!pending); }, [ready, busy, pending, onLock]);
  async function review(update?: typeof change) {
    if (inFlight.current) return;
    setChange(update); inFlight.current = true; const token = generation.current;
    setBusy(true); setMessage('');
    try {
      const response = await fetch('/api/trainer2/plans/amend-exercise-preview', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ planId: next.planId, intent: update ?? { catalogId: 't2:45-degree-back-extension', positions: next.amendmentCandidates } }) });
      if (!response.ok) throw new Error('Preview unavailable');
      const value = amendmentPreview.parse(await response.json());
      if (value.planId !== next.planId || value.expected.planRevisionId !== next.revisionId) throw new Error('Unbound preview');
      if (token === generation.current) setPreview(value);
    } catch { if (token === generation.current) { setMessage('The pending workouts changed. Reload and review again.'); try { await refresh(); } catch { /* Retain the reload guidance when readback is unavailable. */ } } }
    finally { inFlight.current = false; if (token === generation.current) setBusy(false); }
  }
  async function submit(command: AmendPendingExerciseCommand) {
    if (inFlight.current) return; inFlight.current = true; const token = generation.current;
    setBusy(true); setMessage('Saving exercise update…');
    try {
      sessionStorage.setItem(key, canonicalJson(command)); setPending(command);
      const response = await fetch('/api/trainer2/plans/amend-exercise', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: canonicalJson(command) });
      const value = amendmentResponse.parse(await response.json());
      if (value.outcome.actionId !== command.actionId || (value.outcome.status === 'Accepted' && (!response.ok || value.outcome.result.planId !== next.planId || value.outcome.result.contentHash !== command.expected.effectiveHash || value.outcome.result.version !== command.expected.amendmentVersion + 1))) throw new Error('Unbound outcome');
      // Refresh before unlocking START; delayed/rejected reads cannot expose old prescriptions.
      if (token !== generation.current) return;
      const readback = await refresh();
      if (token !== generation.current) return;
      if (value.outcome.status === 'Accepted' && (BigInt(readback.acceptedSequence) < BigInt(value.outcome.acceptedSequence) || (readback.amendment?.version ?? 0) < value.outcome.result.version ||
        (readback.amendment?.version === value.outcome.result.version && (readback.amendment.contentHash !== value.outcome.result.contentHash || readback.amendment.actionId !== command.actionId)))) throw new Error('Unconfirmed readback');
      sessionStorage.removeItem(key); setPending(null); setPreview(null);
      setMessage(value.outcome.status === 'Accepted' ? (!('catalogId' in command.intent) ? 'Working sets updated. Completed and started workouts are unchanged.' : 'Pending back extensions updated. Completed and started workouts are unchanged.') : 'The workout state changed. Review the remaining pending workouts again.');
    } catch { if (token === generation.current) setMessage('Update could not be confirmed. Check again to recover the same request.'); }
    finally { inFlight.current = false; if (token === generation.current) setBusy(false); }
  }
  const workout = program && next.lifecycle === 'Active' && !next.execution ? next.occurrence : null;
  if (!(program && next.amendableIds?.length) && !workout && !preview && !next.amendmentCandidates?.length && !pending && !message) return null;
  return <section className="rounded-xl border border-teal-200 bg-teal-50 p-4" aria-label="Pending exercise update">
    {program && !pending && !preview && <SeriesEditor key={next.acceptedSequence} next={next} disabled={!ready || busy} review={review} />}
    {workout && !pending && !preview && <details>
      <summary className="cursor-pointer py-2 font-semibold">Edit next workout · {workout.name}</summary>
      <p>Change all working sets for one exercise in this workout only.</p>
      <form className="flex flex-wrap gap-3 py-2" onSubmit={event => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        void review({ positions: [{ occurrenceId: workout.id, positionId: String(data.get('position')) }],
          min: Number(data.get('min')), max: Number(data.get('max')), restSeconds: Number(data.get('rest')) });
      }}>
        <select className="w-full" aria-label="Exercise to update" name="position" required>
          {workout.positions.filter(p => p.targets.some(t => t.classification === 'working')).map(p =>
            <option key={p.id} value={p.id}>{p.exercise.name}</option>)}
        </select>
        <label>Min reps <input className="w-16" name="min" required type="number" min={1} max={100}/></label>
        <label>Max reps <input className="w-16" name="max" required type="number" min={1} max={100}/></label>
        <label>Rest (sec) <input className="w-16" name="rest" required type="number" min={0} max={900}/></label>
        <button className={control} disabled={!ready || busy}>Preview working sets</button>
      </form>
    </details>}
    {!!next.amendmentCandidates?.length && <><h2 className="font-semibold">Bodyweight or added plates</h2>
    <p className="text-sm">Use 45-Degree Back Extension in pending workouts. Log 0 lb for bodyweight, or the total weight of plates held. Saved results and started workouts stay unchanged.</p></>}
    {message && <p role="status">{message}</p>}
    {pending ? <button className={control} disabled={busy} onClick={() => void submit(pending)}>Check exercise update</button> : preview ? <>
      {change && 'series' in change ? <ul>{preview.content.replacements.map(r => {
        const day = next.effectiveOccurrences?.find(o => o.id === r.occurrenceId);
        const old = day?.positions.find(p => p.id === r.positionId);
        return <li className="py-1" key={r.positionId}>
          {next.occurrences.find(o => o.occurrenceId === r.occurrenceId)?.stageName} · {day?.name} · {old?.exercise.name} ({old?.targets.length}) → {r.exercise.name} ({r.targets.length} sets)
        </li>;
      })}</ul> : change ? <p>{preview.content.replacements[0].exercise.name} · {change.min}–{change.max} reps · {change.restSeconds}s rest for each working set in this workout only.</p> : <p>{preview.content.replacements.length} pending exercise positions. Sets, reps, effort and rest stay the same; added weight starts unspecified.</p>}
      <button className={control} disabled={!ready || busy} onClick={() => void submit({ schemaVersion: 1, commandType: 'AmendPendingExercise',
        actionId: crypto.randomUUID(), deviceId: crypto.randomUUID(), originatingAccountId: next.accountId, ownershipEpoch, dependsOn: [],
        target: { planId: next.planId }, expected: preview.expected,
        intent: change ?? { catalogId: 't2:45-degree-back-extension', positions: preview.content.replacements.map(p => ({ occurrenceId: p.occurrenceId, positionId: p.positionId })) } })}>Confirm pending exercise update</button>
      <button className={control} disabled={busy} onClick={() => setPreview(null)}>Cancel</button>
    </> : !!next.amendmentCandidates?.length && <button className={control} disabled={!ready || busy} onClick={() => void review()}>Review pending back extensions</button>}
  </section>;
}
