import { useState } from 'react';

export function DraftRecovery({ storageKey }: { storageKey: string }) {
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
    <p>The retained result request could not be read. Copy any values you need before discarding a copy.
      An interrupted save may already be confirmed. Discarding local input leaves server results intact.</p>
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
