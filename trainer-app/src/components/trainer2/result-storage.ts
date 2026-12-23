// Keep the exact command bytes. Previously open tabs may still have a session-only draft.
export function readResultDraft(key: string) {
  const durable = localStorage.getItem(key);
  const legacy = sessionStorage.getItem(key);
  if (legacy === null) return durable;
  if (durable !== null && durable !== legacy) throw new Error('Conflicting retained drafts');
  if (durable === null) localStorage.setItem(key, legacy);
  sessionStorage.removeItem(key);
  return legacy;
}

// A late acknowledgement must not clear a newer draft from another tab.
export function replaceResultDraft(key: string, expected: string | null, next: string | null) {
  if (readResultDraft(key) !== expected) return false;
  if (next === null) localStorage.removeItem(key);
  else localStorage.setItem(key, next);
  return true;
}
