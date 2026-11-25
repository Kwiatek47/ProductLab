import type { SessionStatus } from '../generated/prisma/client';

/** The deadline of a session in progress, from its live state. */
export interface LiveDeadline {
  sessionId: string;
  /** Milliseconds since the Unix epoch. */
  deadlineAt: number;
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
}
