import type { SessionState } from '../api';
import { formatClock, isWarning, useSessionTime } from '../session-time';

interface SessionClocksProps {
  state: SessionState;
  warned: boolean;
}

/**
 * Phase clock and session clock in the session header. The phase clock turns
 * orange when the phase time is up or a phase change is proposed (state 2.3),
 * the session clock in state 2.5.
 */
export function SessionClocks({ state, warned }: SessionClocksProps) {
  const time = useSessionTime(state);
  if (time.sessionSecondsLeft === null) return null;
  const warning = isWarning(time.sessionSecondsLeft, warned);
  const phaseOver = time.phaseSecondsLeft === 0 || state.pendingPhaseProposal !== null;
  return (
    <div className="flex items-center gap-4 text-sm">
      {time.phaseSecondsLeft !== null && (
        <span className="flex items-center gap-1 text-slate-600">
          Faza
          <span
            role="timer"
            aria-label="Czas fazy"
            className={`font-mono text-base font-semibold ${phaseOver ? 'text-orange-600' : 'text-slate-900'}`}
          >
            {formatClock(time.phaseSecondsLeft)}
          </span>
        </span>
      )}
      <span className="flex items-center gap-1 text-slate-600">
        Sesja
        <span
          role="timer"
          aria-label="Czas sesji"
          className={`font-mono text-base font-semibold ${warning ? 'text-orange-600' : 'text-slate-900'}`}
        >
          {formatClock(time.sessionSecondsLeft)}
        </span>
      </span>
    </div>
  );
}
