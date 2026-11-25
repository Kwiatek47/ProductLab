import type { SessionStatus } from '../generated/prisma/client';
import type { StartedPhase } from '../sessions/sessions.service';

/** The deadline of a session in progress, from its live state. */
export interface LiveDeadline {
  sessionId: string;
  /** Milliseconds since the Unix epoch. */
  deadlineAt: number;
  /** End of the current phase, only when a next phase follows: the phase timer (spec 005/R13). */
  phaseEndsAt?: number;
}

/**
 * What the session clock needs from Sessions (spec 005/R17, R18).
 * SessionsService implements it. A separate port from InterviewSessions,
 * so harness tests need no database.
 */
export abstract class SessionLifecycle {
  /**
   * Ends a session in progress: EVALUATING, or ABANDONED when it has no
   * user message and no board element (spec 005/R17). Undefined when the
   * session is not in progress, for example because it already ended.
   */
  abstract endSession(sessionId: string): Promise<SessionStatus | undefined>;
  /** Deadlines of all sessions in progress, read from the live state (spec 005/R18). */
  abstract liveDeadlines(): Promise<LiveDeadline[]>;
  /**
   * Ends the current phase and starts the next one (spec 005/R14). The
   * boards are saved first (spec 004/R6). Undefined when the session is not
   * in progress or has no next phase.
   */
  abstract startNextPhase(sessionId: string): Promise<StartedPhase | undefined>;
}
