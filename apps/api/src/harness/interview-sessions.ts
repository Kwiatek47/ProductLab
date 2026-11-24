import type { Language, Level, MessageRole, SessionStatus } from '../generated/prisma/client';
import type { Board } from '../sessions/board';
import type { MessageView } from '../sessions/session-views';

/** Everything the harness reads to take one turn. */
export interface TurnData {
  sessionId: string;
  status: SessionStatus;
  language: Language;
  level: Level;
  liveNotes: boolean;
  /** With the hidden notes. Never sent to the browser. */
  task: { title: string; text: string; expectedTopics: string[] };
  phase: { id: string; key: string };
  /** Milliseconds since the Unix epoch. */
  phaseEndsAt: number;
  deadlineAt: number;
  /** The current board of the current phase, from the live state. */
  board: Board;
  /** The conversation so far, oldest first. */
  messages: { role: MessageRole; text: string }[];
}

/**
 * What the harness needs from Sessions. The harness reads and writes only
 * through it (spec 005/R20), so harness tests need no database.
 * SessionsService implements it.
 */
export abstract class InterviewSessions {
  /** Undefined when the session does not exist or is not in progress. */
  abstract loadTurn(sessionId: string): Promise<TurnData | undefined>;
  /** Stores an agent message in PostgreSQL before it is emitted (spec 005/R19). */
  abstract saveAgentMessage(sessionId: string, phaseId: string, text: string): Promise<MessageView>;
}
