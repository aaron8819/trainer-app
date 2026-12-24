'use client';

import { z } from 'zod';
import { useState } from 'react';
import { catalog, equipmentOptions } from '@/lib/engine/trainer2/catalog';
import { ConstraintConflict, profileSchema, programRequest, reviewProposal, type TrainingProfile } from '@/lib/engine/trainer2/program-exchange';
import { coachingContext } from './coaching-context';

const binding = z.strictObject({
  id: z.uuid(), brief: z.string(), profile: profileSchema, instructionEpoch: z.number(), exclusions: z.array(z.string()),
  history: z.strictObject({
    scope: z.string(), context: z.string(), ids: z.union([z.literal('latest'), z.array(z.uuid()).min(1).max(20)]),
  }).nullable(),
});
const proposalKey = (account: string) => 'trainer2-program-request:' + account;
const profileKey = (account: string) => 'trainer2-profile:' + account;
const readProfile = (account: string) => profileSchema.parse(JSON.parse(localStorage.getItem(profileKey(account)) ?? '{}'));

async function constraints(account: string) {
  const response = await fetch('/api/trainer2/evidence', { cache: 'no-store' });
  if (!response.ok) throw new Error();
  const data = await response.json();
  if (data.accountId !== account) throw new Error();
  return { instructionEpoch: data.instructionEpoch, exclusions: data.exclusions };
}

export function ProgramRequest({ accountId, evidence, sessions }: {
  accountId: string; evidence?: Awaited<ReturnType<typeof coachingContext>>; sessions?: { id: string }[];
}) {
  const [brief, setBrief] = useState('');
  const [text, setText] = useState('');
  const [message, setMessage] = useState('');
  const [profile, setProfile] = useState(() => {
    try { return readProfile(accountId); } catch { return null; }
  });
  function update(patch: Partial<TrainingProfile>) {
    if (!profile) return;
    const next = { ...profile, ...patch };
    setProfile(next);
    setText('');
    try {
      localStorage.setItem(profileKey(accountId), JSON.stringify(profileSchema.parse(next)));
      localStorage.removeItem(proposalKey(accountId));
      setMessage('Profile saved on this device.');
    } catch { setMessage('Profile could not be saved. Check the fields and browser storage.'); }
  }
  if (!profile) return <p>Profile unavailable. Check browser storage before requesting a program.</p>;
  return <div className="space-y-2 py-4">
    <h3 className="font-semibold">Design my next five-week block</h3>
    <details><summary className="cursor-pointer py-3">Training profile · saved on this device</summary>
      <p>Included in copied requests. Leave unknowns blank. Select all hard exclusions below. Free text needs manual review.</p>
      {(['goals','preferences','schedule','limitations','decisions'] as const).map(field =>
        <label className="block capitalize" key={field}>{field}
          <textarea className="block w-full rounded border p-2" maxLength={field === 'schedule' ? 500 : field === 'decisions' ? 2000 : 1000}
            value={profile[field]} onChange={e => update({ [field]: e.target.value })} />
        </label>)}
      <label>Minutes available per session <input type="number" min={1} max={1440} value={profile.minutes ?? ''}
        onChange={e => update({ minutes: e.target.value ? Number(e.target.value) : null })} /></label>
      <label className="block">Unavailable equipment
        <select multiple className="block w-full" value={profile.unavailable}
          onChange={e => update({ unavailable: Array.from(e.target.selectedOptions, o => o.value) })}>
          {equipmentOptions.map(e => <option key={e}>{e}</option>)}
        </select></label>
      <label>Excluded exercises
        <select multiple className="block w-full" value={profile.excluded}
          onChange={e => update({ excluded: Array.from(e.target.selectedOptions, o => o.value) })}>
          {catalog.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
        </select></label>
    </details>
    <label>Goals, available equipment, time and constraints
      <textarea className="block w-full rounded border p-2" maxLength={4000} value={brief}
        onChange={e => {
          setBrief(e.target.value); setText(''); setMessage('');
          try { localStorage.removeItem(proposalKey(accountId)); } catch { setMessage('Storage unavailable'); }
        }} />
    </label>
    <p>Four sessions each week. {evidence ? 'Includes the selected training history.' : 'Profile only. Select Previous programs to include history.'}</p>
    <button type="button" className="min-h-11 underline" disabled={!brief.trim()} onClick={async () => {
      const id = crypto.randomUUID();
      try {
        const current = await constraints(accountId);
        if (JSON.stringify(readProfile(accountId)) !== JSON.stringify(profile)) throw new Error();
        const history = evidence ? { scope: evidence.scope, context: evidence.context, ids: sessions?.map(s => s.id) ?? 'latest' } : null;
        localStorage.setItem(proposalKey(accountId), JSON.stringify(binding.parse({ id, brief, profile, history, ...current })));
        const request = programRequest(brief.trim(), id, { profile, ...current, evidence });
        try { await navigator.clipboard.writeText(request); setMessage('Paste into ChatGPT or Codex. Bring the JSON response to Create plan.'); }
        catch { setText(request); }
      } catch { setMessage('Could not verify your profile and constraints. Reload and retry.'); }
    }}>Copy personalized program request</button>
    {text && <textarea aria-label="Program request" className="w-full" readOnly value={text} />}
    <p role="status">{message}</p>
  </div>;
}

export function ProgramExchange({ accountId, onDraft }: { accountId: string; onDraft: (doc: ReturnType<typeof reviewProposal>['draft']) => void }) {
  const [input, setInput] = useState('');
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState('');
  const [review, setReview] = useState('');
  return <details className="my-4 rounded-xl border p-4">
    <summary className="cursor-pointer py-3 font-semibold">Create with ChatGPT or Codex</summary>
    <ProgramRequest accountId={accountId} />
    <p>Import the latest request from this account on this device. A new request replaces the previous one.</p>
    <label>Paste program JSON
      <textarea disabled={checking} className="block w-full rounded border p-2" maxLength={60000} value={input}
        onChange={e => { setInput(e.target.value); setError(''); setReview(''); }} />
    </label>
    <button type="button" className="min-h-11 underline" disabled={checking || !input.trim()} onClick={async () => {
      setChecking(true);
      try {
        const key = proposalKey(accountId);
        const raw = localStorage.getItem(key);
        const { id, history, brief, profile, instructionEpoch, exclusions } = binding.parse(JSON.parse(raw ?? 'null'));
        if (history && (await coachingContext(accountId, history.scope, history.ids)).context !== history.context) throw new Error();
        const current = await constraints(accountId);
        if (current.instructionEpoch !== instructionEpoch || JSON.stringify(current.exclusions) !== JSON.stringify(exclusions) ||
          JSON.stringify(readProfile(accountId)) !== JSON.stringify(profile) || localStorage.getItem(key) !== raw) throw new Error();
        const { draft, warnings } = reviewProposal(input, id, { ...profile, excluded: [...profile.excluded, ...exclusions] }, brief);
        const notice = [id, 'AI proposal · advisory and unverified. Check against your request:', brief, ...warnings].join('\n');
        if (review !== notice) { setReview(notice); setError(''); return; }
        localStorage.removeItem(key);
        onDraft(draft);
      } catch (e) {
        setReview('');
        setError(e instanceof ConstraintConflict ? e.message : 'Check the proposal format or prepare a fresh request. History, instructions or profile may have changed.');
      } finally { setChecking(false); }
    }}>{checking ? 'Checking proposal…' : review ? 'Open as unsaved draft' : 'Review proposal'}</button>
    {review && <p className="whitespace-pre-line" role="status">{review.slice(review.indexOf('\n') + 1)}</p>}
    {error && <p role="alert">{error}</p>}
  </details>;
}
