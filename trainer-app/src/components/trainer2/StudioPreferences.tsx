import { LoggerSheet } from './LoggerSheet';
import { pilotLogger } from './studio';
import { OpeningReference } from './OpeningReference';
import { StudioIcon } from './StudioIcon';
import { useState } from 'react';
import { reflectionSchema, readReflection, setupSchema, readSetup, openingKey, readOpening, validOpening, studioKey } from './studio-preferences';
import type { WorkoutIntent } from './training-summary';
import type { NextWorkoutRead } from '@/lib/trainer2-contracts/execution';
import { exerciseTitle } from './exercise-title';
import { targetGroups } from './training-summary';
import { loadLabel } from './pound-display';

export function ExercisePreferences({ storageKey, onSave, noteKey, title, loads }: { title?: string; loads?: string[]; noteKey: string; storageKey: string; onSave: () => void }) {
  const [panel, show] = useState<'note' | 'setup' | null>(null);
  const [note, write] = useState(() => {
    try { return sessionStorage.getItem(noteKey) ?? ''; } catch { return ''; }
  });
  const [failed, fail] = useState(false);
  const [setup, set] = useState(() => readSetup(storageKey));
  const [status, report] = useState('');
  function save() {
    try {
      localStorage.setItem(storageKey, JSON.stringify(setupSchema.parse(setup)));
      onSave();
      report('Saved on this device');
      if (pilotLogger) show(null);
    } catch { report('Could not save on this device'); }
  }
  return <>
      <button type="button" aria-expanded={panel === 'note'} onClick={() => show(panel === 'note' ? null : 'note')}>Note{note && ' •'}</button>
      <button type="button" aria-expanded={panel === 'setup'} onClick={() => show(panel === 'setup' ? null : 'setup')}>Setup</button>
    {pilotLogger && panel && <LoggerSheet title={panel === 'note' ? 'Workout note' : 'Exercise setup'} close={() => {
      set(readSetup(storageKey)); report(''); show(null);
    }}>
      <strong>{title}</strong>
      {panel === 'note' ? <label>Only in this workout tab
        <textarea maxLength={500} value={note} onChange={e => {
          const value = e.target.value;
          write(value);
          try { sessionStorage.setItem(noteKey, value); fail(false); } catch { fail(true); }
        }} />
        {failed && <span role="alert">Storage unavailable. Leaving this exercise will discard this edit.</span>}
      </label> : <>
        <p>Saved in this browser for future workouts with the same exercise and equipment.</p>
        <label>Pinned setup<textarea maxLength={300} placeholder="Seat 4, neutral grip" value={setup.cue}
          onChange={e => set({ ...setup, cue: e.target.value })} /></label>
        {!!loads?.length && <section><strong>Recent loads · lb</strong><p>{loads.join(' · ')}</p></section>}
        <label>Weight step · lb<input type="number" inputMode="decimal" min="2.5" step="2.5" max="100"
          placeholder="Default · 2.5" defaultValue={setup.increment || "2.5"} onChange={e => set({ ...setup, increment: e.target.value })}/></label>
        <label>Rest after each set<select value={setup.rest}
          onChange={e => set({ ...setup, rest: setupSchema.shape.rest.parse(e.target.value) })}>
          {setupSchema.shape.rest.options.map(n => <option key={n} value={n}>{n === '' ? 'Use default' : n === '0' ? 'Off' : n + ' seconds'}</option>)}
        </select></label>
        <button type="button" data-primary onClick={() => setupSchema.safeParse(setup).success ? save() : report('Choose a weight step from 0.25 to 100 lb in quarter-pound units.')}>Save setup</button>
        <p role="status">{status}</p>
      </>}
    </LoggerSheet>}
    {!pilotLogger && panel === 'note' && <label className="block py-2">Workout note · this tab only
      <textarea className="block w-full rounded-lg border p-2" maxLength={500} value={note} onChange={e => {
        const value = e.target.value;
        write(value);
        try { if (value) sessionStorage.setItem(noteKey, value); else sessionStorage.removeItem(noteKey); fail(false); }
        catch { fail(true); }
      }} />
      {failed && <span role="alert">Storage unavailable. Leaving this exercise will discard this edit.</span>}
    </label>}
    {!pilotLogger && panel === 'setup' && <div className="my-2 rounded-xl border p-3" onChange={() => report('')}>
    <label className="block py-2">Pinned cue · this device
      <textarea className="block w-full rounded-lg border p-2" maxLength={300} value={setup.cue}
        onChange={e => set({ ...setup, cue: e.target.value })} />
    </label>
    <label>Rest after logging
      <select className="m-2 min-h-11 rounded-lg border" value={setup.rest}
        onChange={e => set({ ...setup, rest: setupSchema.shape.rest.parse(e.target.value) })}>
        {setupSchema.shape.rest.options.map(n => <option key={n} value={n}>{n === '' ? 'Default' : n === '0' ? 'Off' : n + ' seconds'}</option>)}
      </select>
    </label>
    <label className="block">Available increment
      <select className="m-2 min-h-11 rounded-lg border" value={setup.increment}
        onChange={e => set({ ...setup, increment: setupSchema.shape.increment.parse(e.target.value) })}>
        {Array.from(new Set(['', '0.5', '1', '1.25', '2', '2.5', '5', '10', '15', '20', setup.increment])).map(n => <option key={n} value={n}>{n ? n + ' lb' : 'Ask each time'}</option>)}
      </select>
    </label>
    <button type="button" onClick={save} className="underline">Save setup</button>
    <p aria-live="polite">{status}</p>
    </div>}
  </>;
}

function Opening({ position, storageKey }: { position: WorkoutIntent['positions'][number]; storageKey: string }) {
  const [value, set] = useState(() => readOpening(storageKey, position));
  const [message, report] = useState('');
  const e = position.exercise;
  if (e.kind !== 'catalogSnapshot' || e.loadKind === 'bodyweight' || !position.targets.length) return null;
  function save() {
    if (value && !validOpening(value, position)) return report('Check the weight and use up to two decimal places.');
    try {
      if (value) sessionStorage.setItem(storageKey, value);
      else sessionStorage.removeItem(storageKey);
      report(value ? 'Selected for this tab' : 'Selection removed');
    } catch { report('Storage unavailable. Enter your load while logging.'); }
  }
  const convention = e.loadKind === 'assistance' ? 'assistance' : e.loadKind === 'addedLoad' ? 'added load' :
    ({ perImplement: 'per implement', barbellTotal: 'barbell total', machineDisplayed: 'machine display',
      machinePlatesPerArm: 'plates per arm', machineAddedPlatesTotal: 'total plates added', smithPlatesTotal: 'Smith plates added' } as Record<string, string>)[e.convention];
  return <div className="border-t py-3">
    <label className="block font-semibold">{exerciseTitle(e)} · {convention} (lb)
      <input className="my-2 block min-h-11 w-full rounded-lg border px-3" inputMode="decimal"
        value={value} onChange={event => { set(event.target.value); report(''); }} />
    </label>
    <p>Planned · {loadLabel(position.targets[0].measurement)}</p>
    <button type="button" onClick={save} className="min-h-11 underline">{value ? 'Choose load' : 'Clear choice'}</button>
    <span aria-live="polite" className="ml-2 text-sm">{message}</span>
  </div>;
}

export function OpeningLoads({ next, epoch, workout, featuredId }: {
  next: NextWorkoutRead; epoch: number; workout: WorkoutIntent; featuredId?: string;
}) {
  const focus = workout.positions.find(p => p.exercise.kind === 'catalogSnapshot' && p.exercise.loadKind !== 'bodyweight' && p.targets.length);
  if (!focus) return null;
  const target = targetGroups(focus.targets)[0];
  return <details data-opening className="rounded-3xl p-5">
    {featuredId === focus.id ? <summary className="flex cursor-pointer items-center gap-3">
      <StudioIcon name="spark" />
      <span>Choose starting weights</span>
      <StudioIcon name="right" />
    </summary> : <summary className="flex cursor-pointer items-start gap-3"><StudioIcon name="spark" />
      <span><span className="block text-xs font-bold uppercase tracking-wider">{exerciseTitle(focus.exercise)}</span>
        <strong className="my-1 block text-xl tracking-tight">Opening target</strong>
        <span className="block text-sm">{target.count} × {target.label}</span>
        {focus.targets[0].measurement && <strong className="block">Planned · {loadLabel(focus.targets[0].measurement)}</strong>}
        <OpeningReference key={[next.accountId, next.revisionId, next.acceptedSequence, focus.id].join(':')}
          next={next} workout={workout} focus={focus} />
        <span className="mt-3 flex min-h-11 items-center justify-between border-t border-current/15 pt-2 text-sm font-semibold">
          Choose starting weights<StudioIcon name="right" />
        </span></span></summary>}
    <p className="my-2 text-sm">Choose a first-set weight here, then confirm it in the logger. Choices stay in this tab and never edit the program.</p>
    {workout.positions.map(p => {
      const key = openingKey(next.accountId, epoch, next.revisionId, next.amendment, p);
      return <Opening key={key} position={p} storageKey={key} />;
    })}
  </details>;
}

export function SessionReflection({ account, epoch, id }: { account: string; epoch: number; id: string }) {
  const key = studioKey(account, epoch, 'reflection:' + id);
  const [entry, set] = useState<{ note: string; rating: string }>(() => readReflection(key) ?? { note: '', rating: '' });
  const [status, report] = useState('');
  return <section aria-label="Workout reflection" className="my-4 rounded-xl border p-4">
    <h3>How did it feel?</h3>
    <div className="my-2 flex flex-wrap gap-2">{reflectionSchema.shape.rating.options.map(r => <button type="button" key={r}
      className="min-h-11 rounded-xl border px-3 aria-pressed:bg-green-900 aria-pressed:text-white"
      aria-pressed={entry.rating === r} onClick={() => { set({ ...entry, rating: r }); report(''); }}>{r}</button>)}</div>
    <label>Workout notes · stored only on this device
      <textarea className="block w-full rounded-lg border p-2" value={entry.note} maxLength={800}
        onChange={e => { set({ ...entry, note: e.target.value }); report(''); }} />
    </label>
    <button type="button" className="min-h-11 underline" disabled={!entry.rating} onClick={() => {
      try { localStorage.setItem(key, JSON.stringify(entry)); report('Saved on this device'); }
      catch { report('Could not save on this device'); }
    }}>Save reflection</button>
    <button type="button" className="ml-3 min-h-11 underline" onClick={() => {
      try { localStorage.removeItem(key); set({ note: '', rating: '' }); report('Cleared'); }
      catch { report('Could not clear on this device'); }
    }}>Clear reflection</button>
    <span aria-live="polite">{status}</span>
  </section>;
}
