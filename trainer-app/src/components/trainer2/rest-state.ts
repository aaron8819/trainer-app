
export type RestState = { version: 1; seen: string[]; event: string; recordedAt: number; deadline: number; duration: number };
export const restKey = (account: string, execution: string) => `trainer2-rest:${account}:${execution}`;
export function readRest(raw: string | null): RestState | null {
  try {
    const s = JSON.parse(raw ?? 'null');
    return s?.version === 1 && Array.isArray(s.seen) && s.seen.every((v: unknown) => typeof v === 'string') &&
      typeof s.event === 'string' && [s.recordedAt, s.deadline, s.duration].every(Number.isFinite) && s.duration > 0 ? s : null;
  } catch { return null; }
}
// recordedAt is the device action time. Acknowledgement never moves the deadline.
export function startLocalRest(state: RestState | null, actionId: string, recordedAt: number, seconds: number): RestState {
  if (state?.seen.includes(actionId)) return state;
  const seen = [...(state?.seen ?? []), actionId];
  if (state && state.recordedAt >= recordedAt) return { ...state, seen };
  const duration = Math.max(1, seconds * 1000);
  return { version: 1, seen, event: actionId, recordedAt, deadline: recordedAt + seconds * 1000, duration };
}
// A new deadline can arrive between UI clock ticks. Never display more than
// the timer's duration just because the last tick predates its start.
export const restRemaining = (state: RestState, now: number) => Math.max(0, Math.ceil(Math.min(state.duration, state.deadline - now) / 1000));
