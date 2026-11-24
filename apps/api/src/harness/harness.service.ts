import { Injectable, Logger } from '@nestjs/common';
import { findPhase } from '../catalog/definitions';
import { Clock } from '../common/clock';
import { EventBus } from '../events/event-bus';
import { LlmClient } from '../llm/llm.client';
import { buildInterviewerRequest } from './context-builder';
import { interviewHint, TurnTrigger } from './interview-plan';
import { InterviewSessions } from './interview-sessions';
import { Interviewer } from './interviewer';
import { SessionQueue } from './session-queue';

/** An event on the session queue. T06 and T07 add board changes, silence and timers. */
export interface HarnessEvent {
  type: TurnTrigger;
}

/** Work that replaces the turns of a session, for example its end (see `interrupt`). */
interface InterruptEvent {
  type: 'interrupt';
  task: () => Promise<void>;
}

/**
 * Runs the live interview (architecture.md, "Agent harness"). Code controls
 * the flow, the interviewer only talks. Reads and writes only through
 * InterviewSessions and publishes only on the event bus (spec 005/R20).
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

  constructor(
    private readonly sessions: InterviewSessions,
    llm: LlmClient,
    private readonly bus: EventBus,
    private readonly clock: Clock,
  ) {
    this.interviewer = new Interviewer(llm);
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

      const hint = interviewHint({
        trigger: event.type,
        phase,
        now: this.clock.now(),
        phaseEndsAt: turn.phaseEndsAt,
        deadlineAt: turn.deadlineAt,
      });
      this.setThinking(sessionId, true);
      const result = await this.interviewer.ask(buildInterviewerRequest(turn, phase, hint), {
        language: turn.language,
        // The agent always answers a user message (spec 005/R7). The first turn asks a question.
        requireSay: true,
        signal,
      });
      // Undefined: a newer event arrived during the call, so this answer is dropped (spec 005/R4).
      if (!result) return;
      if (result.fallback) this.logger.warn(`Session ${sessionId}: the interviewer failed twice, fallback sent`);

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

  private setThinking(sessionId: string, active: boolean): void {
    if (this.thinking.has(sessionId) === active) return;
    if (active) this.thinking.add(sessionId);
    else this.thinking.delete(sessionId);
    this.bus.publish(sessionId, { type: 'agent:thinking', payload: { active } });
  }
}
