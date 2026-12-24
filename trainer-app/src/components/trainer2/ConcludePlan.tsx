'use client';

import { useState } from 'react';
import type { NextWorkoutRead } from '@/lib/trainer2-contracts/execution';
import { concludePlanResponse, type ConcludePlanCommand } from '@/lib/trainer2-contracts/conclude-plan';

export function ConcludePlan({ next, ownershipEpoch }: { next: NextWorkoutRead; ownershipEpoch: number }) {
  const [pending, setPending] = useState<ConcludePlanCommand>();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  if (next.lifecycle !== 'Active') return null;
  async function submit(command: ConcludePlanCommand) {
    setBusy(true);
    try {
      const response = await fetch('/api/trainer2/plans/conclude', { method: 'POST',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(command) });
      const { outcome } = concludePlanResponse.parse(await response.json());
      if (outcome.actionId !== command.actionId) throw new Error();
      if (outcome.status !== 'Accepted') {
        setPending(undefined);
        setMessage('Could not end this program. Reload and review the current program and any open workout.');
        return;
      }
      if (outcome.result.planId !== next.planId || outcome.result.revisionId !== command.expected.planRevisionId) throw new Error();
      window.location.assign('/trainer2?view=program');
    } catch {
      setMessage('Outcome unknown. Check again with the same request.');
    } finally { setBusy(false); }
  }
  return <details className="my-4 rounded-xl border p-4">
    <summary className="cursor-pointer font-semibold">End program early</summary>
    {next.execution ? <p>Finish or discard your open workout first.</p> : <>
      <p>All remaining workouts will close. Saved workouts and prescriptions stay in Previous programs. You can activate another draft afterward. This cannot be undone.</p>
      {pending ? <>
        <button className="min-h-11 underline" disabled={busy} onClick={() => void submit(pending)}>{message ? 'Check again' : 'Confirm end program'}</button>
        {!message && <button className="ml-4 min-h-11" disabled={busy} onClick={() => setPending(undefined)}>Cancel</button>}
      </> : <button className="min-h-11 underline" onClick={() => {
        setMessage('');
        setPending({ schemaVersion: 1, actionId: crypto.randomUUID(), deviceId: crypto.randomUUID(), commandType: 'ConcludePlan',
          originatingAccountId: next.accountId, ownershipEpoch, dependsOn: [], target: { planId: next.planId },
          expected: { planRevisionId: next.revisionId, acceptedSequence: next.acceptedSequence }, intent: {} });
      }}>End this program</button>}
    </>}
    <p role="status">{message}</p>
  </details>;
}
