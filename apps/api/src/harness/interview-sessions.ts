import type { Language, Level, MessageRole, SessionStatus } from '../generated/prisma/client';
import type { ObservationView, RequirementView } from '../sessions/requirement-views';
import type { Board } from '../sessions/board';
import type { MessageView } from '../sessions/session-views';
import type { InterviewerNote } from './interviewer';
import type { PlannedRequirement } from './requirement-release';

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
  startedAt: number;
  phaseEndsAt: number;
  deadlineAt: number;
  /** All planned requirements of the session, released or not, in a stable order (spec 003/R4). */
  requirements: PlannedRequirement[];
  /** Expected topics the interviewer reported as covered in earlier turns (spec 005/R6). */
  coveredTopics: string[];
  /** The current board of the current phase, from the live state. */
  board: Board;
  /** The conversation so far, oldest first. */
  messages: { role: MessageRole; text: string }[];
  /** The phase after the current one. Undefined in the last phase: it gets no proposal (spec 005/R13). */
  nextPhase: PhaseView | undefined;
  /** True while a proposal of the next phase waits for the user (spec 005/R14). */
  pendingPhaseProposal: boolean;
  /** Milliseconds since the Unix epoch. No proposal before this time, for example 3 minutes after a decline. 0 when free. */
  nextProposalAt: number;
  /** Final boards of the earlier phases, oldest first (spec 005/R8). */
  earlierBoards: { phaseName: string; board: Board }[];
  /** True in a phase after the first one until the agent spoke in it: the turn must introduce the phase. */
  awaitsPhaseIntro: boolean;
}

/** A phase as the user sees it in a proposal (`phase:proposed`). */
export interface PhaseView {
  id: string;
  key: string;
  /** Polish name. */
  name: string;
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
  /**
   * Releases a planned requirement in the phase, now (spec 005/R11).
   * Undefined when it was already released or is not of this session.
   */
  abstract releaseRequirement(sessionId: string, requirementId: string, phaseId: string): Promise<RequirementView | undefined>;
  /** Stores live notes in PostgreSQL before they are emitted (spec 005/R12, R19). */
  abstract saveObservations(sessionId: string, phaseId: string, notes: InterviewerNote[]): Promise<ObservationView[]>;
  /** Adds expected topics to the covered ones of the session. */
  abstract addCoveredTopics(sessionId: string, topics: string[]): Promise<void>;
  /**
   * Stores a proposal of the next phase that waits for the user (spec 005/R13).
   * False when a proposal already waits or the session is not in progress.
   */
  abstract proposePhase(sessionId: string, nextPhaseId: string): Promise<boolean>;
}
