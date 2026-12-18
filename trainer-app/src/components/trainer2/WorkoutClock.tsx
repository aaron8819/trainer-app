import { StudioIcon } from './StudioIcon';
import { useEffect, useState } from 'react';
import { type RestState } from './rest-state';

export type ClockState = { pausedAt: number | null; excluded: number };
export const runningClock: ClockState = { pausedAt: null, excluded: 0 };

export function readClock(key: string): ClockState {
  try {
    const c = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (c && (c.pausedAt === null || Number.isFinite(c.pausedAt)) && Number.isFinite(c.excluded) && c.excluded >= 0) return c;
  } catch { /* Local timing is optional. */ }
  return runningClock;
}

export function toggleClock(clock: ClockState, rest: RestState | null, now: number, latest = rest) {
  if (clock.pausedAt === null) return { clock: { ...clock, pausedAt: now }, rest: latest };
  const gap = Math.max(0, now - clock.pausedAt);
  const frozen = rest && latest?.event === rest.event && latest.deadline === rest.deadline && rest.deadline > clock.pausedAt;
  return {
    clock: { pausedAt: null, excluded: clock.excluded + gap },
    rest: frozen ? { ...latest, deadline: latest.deadline + gap } : latest,
  };
}

export function WorkoutClock({ clock, started, onToggle }: {
  clock: ClockState; started: string; onToggle: () => void;
}) {
  const [now, tick] = useState(0);
  useEffect(() => {
    if (clock.pausedAt !== null) return;
    function update() {
      tick(Date.now());
      timer = setTimeout(update, 1000);
    }
    let timer = setTimeout(update, 0);
    return () => clearTimeout(timer);
  }, [clock.pausedAt]);
  const elapsed = Math.max(0, Math.floor(((clock.pausedAt ?? now) - clock.excluded - Date.parse(started)) / 1000) || 0);
  return <div className="flex items-center justify-between text-sm tabular-nums">
    <button type="button" aria-label={clock.pausedAt ? 'Resume timers' : 'Pause timers'} onClick={onToggle} className="flex items-center gap-1">
      <StudioIcon name={clock.pausedAt ? 'Train' : 'pause'} />
      <span><span className="sr-only">{clock.pausedAt ? 'Paused' : 'Elapsed'} · </span>{Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, '0')}</span>
    </button>
  </div>;
}
