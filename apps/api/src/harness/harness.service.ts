import { Injectable, Logger } from '@nestjs/common';
import { findPhase } from '../catalog/definitions';
import { Clock } from '../common/clock';
import { EventBus } from '../events/event-bus';
import { LlmClient } from '../llm/llm.client';
import { buildInterviewerRequest } from './context-builder';
import { interviewHint, isOwnInitiative, TurnTrigger } from './interview-plan';
import { InterviewSessions } from './interview-sessions';
import { Interviewer } from './interviewer';
import { SessionQueue } from './session-queue';

/**
 * A recording lasts at most 60 seconds (spec 006/R1). After this time the
 * flag is ignored, so a client that never ends a recording cannot block the agent.
 */
const RECORDING_LIMIT_MILLISECONDS = 65_000;

/** An event on the session queue. T06 and T07 add board changes, silence and timers. */
export interface HarnessEvent {
  type: TurnTrigger;
}

/**
 * Runs the live interview (architecture.md, "Agent harness"). Code controls
 * the flow, the interviewer only talks. Reads and writes only through
 * InterviewSessions and publishes only on the event bus (spec 005/R20).
 */
@Injectable()
export class HarnessService {
  private readonly logger = new Logger(HarnessService.name);
  private readonly queue = new SessionQueue<HarnessEvent>(
    (sessionId, event, signal) => this.takeTurn(sessionId, event, signal),
    (error, sessionId) =>
      this.logger.error(`Turn of session ${sessionId} failed: ${error instanceof Error ? error.stack : String(error)}`),
  );
  private readonly interviewer: Interviewer;
  private readonly thinking = new Set<string>();
  /** Sessions whose user records now, with the start time of the recording. */
  private readonly recordingSince = new Map<string, number>();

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

  /** True while an interviewer call of the session runs (spec 005/R10). */
  isThinking(sessionId: string): boolean {
    return this.thinking.has(sessionId);
  }

  /** The user started or ended a recording (spec 006/R5). */
  setRecording(sessionId: string, active: boolean): void {
    if (active) this.recordingSince.set(sessionId, this.clock.now());
    else this.recordingSince.delete(sessionId);
  }

  /** True while the user records. The agent takes no own-initiative turn then (spec 006/R5). */
  isRecording(sessionId: string): boolean {
    const since = this.recordingSince.get(sessionId);
    if (since === undefined) return false;
    if (this.clock.now() - since <= RECORDING_LIMIT_MILLISECONDS) return true;
    this.recordingSince.delete(sessionId);
    return false;
  }

  private async takeTurn(sessionId: string, event: HarnessEvent, signal: AbortSignal): Promise<void> {
    try {
      const turn = await this.sessions.loadTurn(sessionId);
      if (!turn || turn.status !== 'IN_PROGRESS' || signal.aborted) return;
      if (isOwnInitiative(event.type) && this.isRecording(sessionId)) return;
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
      // The user started recording during the call: the agent must not speak on its own now (spec 006/R5).
      if (isOwnInitiative(event.type) && this.isRecording(sessionId)) return;
      if (result.fallback) this.logger.warn(`Session ${sessionId}: the interviewer failed twice, fallback sent`);

      const message = await this.sessions.saveAgentMessage(sessionId, turn.phase.id, result.answer.say);
      this.bus.publish(sessionId, { type: 'message:new', payload: message });
    } finally {
      // When aborted, the newer turn runs next and owns the indicator.
      if (!signal.aborted) this.setThinking(sessionId, false);
    }
  }

  private setThinking(sessionId: string, active: boolean): void {
    if (this.thinking.has(sessionId) === active) return;
    if (active) this.thinking.add(sessionId);
    else this.thinking.delete(sessionId);
    this.bus.publish(sessionId, { type: 'agent:thinking', payload: { active } });
  }
}
