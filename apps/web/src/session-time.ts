import { useEffect, useState } from 'react';
import type { SessionState } from './api';

/** The warning shows this long before the session ends (spec 005/R15). */
export const WARNING_SECONDS = 5 * 60;

export interface SessionTime {
  /** Null when the state has no deadline. */
  sessionSecondsLeft: number | null;
  /** Null when no phase is active. */
  phaseSecondsLeft: number | null;
}

/**
 * Seconds left until the session deadline and the end of the active phase,
 * updated every second. Counted from the timestamps in the state, so a
 * refresh or a lost connection does not stop or reset the clock (spec 005/R18).
 * Use it only in components that exist while the session is in progress.
 */
export function useSessionTime(state: SessionState): SessionTime {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, []);
  const phaseEndsAt = state.phases.find((phase) => phase.status === 'ACTIVE')?.endsAt ?? null;
  return { sessionSecondsLeft: secondsUntil(state.deadlineAt, now), phaseSecondsLeft: secondsUntil(phaseEndsAt, now) };
}

/** State 2.5: after `timer:warning`, or from the deadline after a refresh. */
export function isWarning(sessionSecondsLeft: number | null, warned: boolean): boolean {
  return warned || (sessionSecondsLeft !== null && sessionSecondsLeft <= WARNING_SECONDS);
}

/** "14:05" for 845 seconds. */
export function formatClock(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  return `${String(minutes).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}

function secondsUntil(iso: string | null, now: number): number | null {
  return iso ? Math.max(0, Math.ceil((Date.parse(iso) - now) / 1000)) : null;
}
