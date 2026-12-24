import { createContext, useState } from 'react';

export type UnreadableCommand = { storageKey: string; request: string };
// A locked controller may be mounted inside an inactive exercise or a closed menu.
export const CommandRecovery = createContext<((command: UnreadableCommand) => void) | null>(null);

export function DraftRecovery({ storageKey, request = 'result request' }: { storageKey: string; request?: string }) {
  const [error, setError] = useState('');
  const [copies] = useState(() => {
    try {
      return [localStorage, sessionStorage].flatMap((storage, i) => {
        const raw = storage.getItem(storageKey);
        return raw === null ? [] : [{ storage, raw, label: i ? 'tab' : 'device' }];
      });
    } catch { return []; }
  });
  return <section role="alert">
    <p>The retained {request} could not be read. Copy any values you need before discarding a copy.
      This action may already have succeeded. Discarding a local copy leaves server results intact.
      Check the reloaded workout before trying again.</p>
    {copies.length === 0 && <p>Browser storage is unavailable or has changed. Enable storage and reload.</p>}
    {copies.map(({ storage, raw, label }) => <div key={label}>
      <textarea readOnly aria-label={'Retained ' + label + ' input'} value={raw} className="w-full" />
      <button type="button" className="min-h-11 underline" onClick={() => {
        if (!window.confirm('Discard only this local copy and reload confirmed results?')) return;
        try {
          if (storage.getItem(storageKey) !== raw) throw new Error();
          storage.removeItem(storageKey);
          window.location.reload();
        } catch { setError('Storage changed or is unavailable. Reload to check again.'); }
      }}>Discard {label} copy</button>
    </div>)}
    <button type="button" className="min-h-11 underline" onClick={() => window.location.reload()}>Reload confirmed results</button>
    {error}
  </section>;
}
