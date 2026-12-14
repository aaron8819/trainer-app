import { useState } from 'react';
import { z } from 'zod';
import { reflectionSchema, setupSchema, studioKey } from './studio-preferences';

const archive = z.object({
  version: z.literal(1), account: z.string(), epoch: z.number().int(),
  entries: z.array(z.tuple([z.string().max(8192), z.string().max(8192)])).max(5000),
}).strict();

function valid(scope: string, value: string) {
  try {
    if (scope.startsWith('setup:')) return setupSchema.strict().safeParse(JSON.parse(value)).success;
    if (scope.startsWith('reflection:')) return reflectionSchema.strict().safeParse(JSON.parse(value)).success;
    const parts = JSON.parse(scope);
    return Array.isArray(parts) && parts.length === 5 && parts[0] === 'swap' && /^t2:[a-z0-9-]+$/.test(value);
  } catch { return false; }
}

export function personalArchive(account: string, epoch: number) {
  const entries: [string, string][] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key?.startsWith('studio:')) continue;
    try {
      const [owner, version, scope] = JSON.parse(key.slice(7));
      const value = localStorage.getItem(key);
      if (owner === account && version === epoch && value && valid(scope, value)) entries.push([scope, value]);
    } catch { /* Ignore unrelated or malformed keys. */ }
  }
  return archive.parse({ version: 1, account, epoch, entries });
}

export function restorePersonal(input: unknown, account: string, epoch: number) {
  const data = archive.parse(input);
  if (data.account !== account || data.epoch !== epoch || data.entries.some(([key, value]) => !valid(key, value)))
    throw new Error('Invalid backup');
  let restored = 0;
  for (const [scope, value] of data.entries) {
    const key = studioKey(account, epoch, scope);
    if (localStorage.getItem(key) !== null) continue;
    localStorage.setItem(key, value);
    restored++;
  }
  return restored;
}

export function PersonalBackup({ account, epoch }: { account: string; epoch: number }) {
  const [status, report] = useState('');
  return <details className="my-5 rounded-2xl border p-4">
    <summary className="cursor-pointer font-semibold">Move notes and preferences</summary>
    <p className="my-2">Ratings, notes, exercise settings and swap choices stay on this device. Keep this file private.
      Restore on another device with the same account. Existing entries stay unchanged.</p>
    <button type="button" className="min-h-11 underline" onClick={() => {
      try {
        const data = personalArchive(account, epoch);
        const link = document.createElement('a');
        const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
        if (blob.size > 5_000_000) return report('Backup exceeds the 5 MB restore limit.');
        link.href = URL.createObjectURL(blob);
        link.download = 'trainer-personal.json';
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 1000);
        report(data.entries.length + ' entries exported');
      } catch { report('Could not export this device’s settings.'); }
    }}>Download backup</button>
    <label className="block">Restore backup
      <input type="file" accept=".json" className="block max-w-full py-2" onChange={async event => {
        const file = event.target.files?.[0];
        if (!file) return;
        event.target.value = '';
        try {
          if (file.size > 5_000_000) throw new Error();
          report(restorePersonal(JSON.parse(await file.text()), account, epoch) + ' entries restored. Refresh to see changes.');
        } catch { report('Restore incomplete. Check the account, backup file and device storage.'); }
      }} />
    </label>
    <p role="status">{status}</p>
  </details>;
}
