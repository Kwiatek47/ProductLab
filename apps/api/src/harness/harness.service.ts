import { Injectable, Logger } from '@nestjs/common';
import { findPhase } from '../catalog/definitions';
import { Clock } from '../common/clock';
import { Timers } from '../common/timers';
import { EventBus } from '../events/event-bus';
import { LlmClient } from '../llm/llm.client';
import { Board, EMPTY_BOARD } from '../sessions/board';
import { boardChanges, describeBoard } from './board-translator';
import { buildInterviewerRequest } from './context-builder';
import { interviewHint, TurnTrigger } from './interview-plan';
import { InterviewSessions, TurnData } from './interview-sessions';
import { Interviewer } from './interviewer';
import { OwnTurnTriggers } from './own-turn-triggers';
import { SessionQueue } from './session-queue';

/** An event on the session queue. Silence (iteration 2) and the phase timer (T14) come later. */
export interface HarnessEvent {
  type: TurnTrigger;
}

/** Work that replaces the turns of a session, for example its end (see `interrupt`). */
interface InterruptEvent {
  type: 'interrupt';
  task: () => Promise<void>;
}

/** The board the agent saw in its last finished turn, per phase. */
interface SeenBoard {
  phaseId: string;
  board: Board;
}

/**
 * Runs the live interview (architecture.md, "Agent harness"). Code controls
 * the flow, the interviewer only talks. Reads and writes only through
 * InterviewSessions and publishes only on the event bus (spec 005/R20).
 * It never writes a board (spec 004/R9).
 */
@Injectable()
export class HarnessService {
  private readonly logger = new Logger(HarnessService.name);
  private readonly queue = new SessionQueue<HarnessEvent | InterruptEvent>(
    (sessionId, event, signal) =>
      event.type === 'interrupt' ? this.runInterrupt(sessionId, event.task) : this.takeTurn(sessionId, event, signal),
    (error, sessionId) =>
      this.logger.error(`Turn of session ${sessionId} failed: ${error instanceof Error ? error.stack : String(error)}`),
  );
  private readonly interviewer: Interviewer;
  private readonly thinking = new Set<string>();
  private readonly ownTurns: OwnTurnTriggers;
  /**
   * In process memory: after an API restart the first turn shows the whole
   * board as added. One API instance (architecture.md, "Scaling path").
   */
  private readonly seenBoards = new Map<string, SeenBoard>();

  constructor(
    private readonly sessions: InterviewSessions,
    llm: LlmClient,
    private readonly bus: EventBus,
    private readonly clock: Clock,
    timers: Timers,
  ) {
    this.interviewer = new Interviewer(llm);
    this.ownTurns = new OwnTurnTriggers(clock, timers, (sessionId, type) => this.handle(sessionId, { type }));
  }

  /** Puts the event on the session queue. Resolves when the turn ended or was dropped. */
  handle(sessionId: string, event: HarnessEvent): Promise<void> {
    return this.queue.push(sessionId, event);
  }

  /**
   * Drops the turn that runs or waits (its answer is not shown) and runs
   * `task` on the session queue. Used to end the session: a deadline during
   * an interviewer call drops the answer (spec 005, "Edge cases").
   * Resolves when the task ended. Never rejects: errors are logged.
   */
  interrupt(sessionId: string, task: () => Promise<void>): Promise<void> {
    return this.queue.push(sessionId, { type: 'interrupt', task });
  }

  /** The user changed the board (more than a move): a turn follows 10 seconds after the last change (spec 005/R7). */
  boardChanged(sessionId: string): void {
    this.ownTurns.boardChanged(sessionId);
  }

  /**
   * Stops the live interview of a session that no longer exists, for example
   * after an account delete (spec 001/R9): a running call is dropped, and the
   * pending own turn and the last seen board are forgotten.
   */
  stop(sessionId: string): void {
    this.queue.cancel(sessionId);
    this.thinking.delete(sessionId);
    this.ownTurns.forget(sessionId);
    this.seenBoards.delete(sessionId);
  }

  /** True while an interviewer call of the session runs (spec 005/R10). */
  isThinking(sessionId: string): boolean {
    return this.thinking.has(sessionId);
  }

  private async takeTurn(sessionId: string, event: HarnessEvent, signal: AbortSignal): Promise<void> {
    try {
      const turn = await this.sessions.loadTurn(sessionId);
      if (!turn || turn.status !== 'IN_PROGRESS' || signal.aborted) return;
      const phase = findPhase(turn.phase.key);
      if (!phase) throw new Error(`Unknown phase ${turn.phase.key}`);

      const trigger = effectiveTrigger(event.type, turn);
      const previous = this.seenBoard(sessionId, turn.phase.id);
      // An own turn with nothing new on the board, for example after a move only, makes no call.
      if (trigger === 'board-change' && boardChanges(turn.board, previous).length === 0) return;

      const hint = interviewHint({
        trigger,
        phase,
        now: this.clock.now(),
        phaseEndsAt: turn.phaseEndsAt,
        deadlineAt: turn.deadlineAt,
      });
      this.setThinking(sessionId, true);
      const request = buildInterviewerRequest(turn, phase, hint, describeBoard(turn.board, previous));
      const result = await this.interviewer.ask(request, {
        language: turn.language,
        // The agent always answers a user message and asks a first question (spec 005/R7).
        // On its own it may stay silent.
        requireSay: trigger !== 'board-change',
        signal,
      });
      // Undefined: a newer event arrived during the call, so this answer is dropped (spec 005/R4).
      if (!result) return;
      if (result.fallback) this.logger.warn(`Session ${sessionId}: the interviewer failed twice, fallback sent`);

      this.seenBoards.set(sessionId, { phaseId: turn.phase.id, board: turn.board });
      if (result.answer.say === '') return;
      const message = await this.sessions.saveAgentMessage(sessionId, turn.phase.id, result.answer.say);
      this.bus.publish(sessionId, { type: 'message:new', payload: message });
    } finally {
      // When aborted, the newer turn runs next and owns the indicator.
      if (!signal.aborted) this.setThinking(sessionId, false);
    }
  }

  private async runInterrupt(sessionId: string, task: () => Promise<void>): Promise<void> {
    // A dropped turn leaves the indicator on for the next turn; there is none.
    this.setThinking(sessionId, false);
    await task();
  }

  private seenBoard(sessionId: string, phaseId: string): Board {
    const seen = this.seenBoards.get(sessionId);
    return seen?.phaseId === phaseId ? seen.board : EMPTY_BOARD;
  }

  private setThinking(sessionId: string, active: boolean): void {
    if (this.thinking.has(sessionId) === active) return;
    if (active) this.thinking.add(sessionId);
    else this.thinking.delete(sessionId);
    this.bus.publish(sessionId, { type: 'agent:thinking', payload: { active } });
  }
}

/**
 * What the turn must do. A newer event aborts the running turn, so a board
 * change can replace the turn of the first question or of a user message.
 * The newer turn then still asks or answers (spec 005/R7).
 */
function effectiveTrigger(trigger: TurnTrigger, turn: TurnData): TurnTrigger {
  if (trigger !== 'board-change') return trigger;
  if (!turn.messages.some((message) => message.role === 'AGENT')) return 'start';
  if (turn.messages.at(-1)?.role === 'USER') return 'user-message';
  return trigger;
}
