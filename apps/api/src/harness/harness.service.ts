import { Injectable, Logger } from '@nestjs/common';
import { findPhase, PhaseDefinition } from '../catalog/definitions';
import { Clock } from '../common/clock';
import { EventBus } from '../events/event-bus';
import { LlmClient } from '../llm/llm.client';
import { buildInterviewerRequest } from './context-builder';
import { coveredExpectedTopics, uncoveredTopics } from './covered-topics';
import { interviewHint, TurnTrigger } from './interview-plan';
import { InterviewSessions, TurnData } from './interview-sessions';
import { InterviewerAnswer, Interviewer } from './interviewer';
import { dueRequirement } from './requirement-release';
import { SessionQueue } from './session-queue';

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

  private async takeTurn(sessionId: string, event: HarnessEvent, signal: AbortSignal): Promise<void> {
    try {
      const turn = await this.sessions.loadTurn(sessionId);
      if (!turn || turn.status !== 'IN_PROGRESS' || signal.aborted) return;
      const phase = findPhase(turn.phase.key);
      if (!phase) throw new Error(`Unknown phase ${turn.phase.key}`);

      const now = this.clock.now();
      const release = dueRequirement({
        now,
        startedAt: turn.startedAt,
        deadlineAt: turn.deadlineAt,
        userMessages: turn.messages.filter((message) => message.role === 'USER').length,
        requirements: turn.requirements,
      });
      const hint = interviewHint({
        trigger: event.type,
        phase,
        now,
        phaseEndsAt: turn.phaseEndsAt,
        deadlineAt: turn.deadlineAt,
        newRequirement: release?.text,
        // A task without expected topics gets no topic line.
        uncoveredTopics:
          turn.task.expectedTopics.length > 0 ? uncoveredTopics(turn.task.expectedTopics, turn.coveredTopics) : undefined,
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

      // The fallback sentence does not announce the requirement: the next turn releases it.
      if (release && !result.fallback) {
        const requirement = await this.sessions.releaseRequirement(sessionId, release.id, turn.phase.id);
        if (requirement) this.bus.publish(sessionId, { type: 'requirement:new', payload: requirement });
      }
      const message = await this.sessions.saveAgentMessage(sessionId, turn.phase.id, result.answer.say);
      this.bus.publish(sessionId, { type: 'message:new', payload: message });
      await this.recordNotesAndTopics(sessionId, turn, phase, result.answer);
    } finally {
      // When aborted, the newer turn runs next and owns the indicator.
      if (!signal.aborted) this.setThinking(sessionId, false);
    }
  }

  /**
   * Live notes of the phase criteria are stored, then emitted, only when live
   * notes are on (spec 005/R12, R19). Reported expected topics are kept for
   * the next hints (spec 005/R6).
   */
  private async recordNotesAndTopics(
    sessionId: string,
    turn: TurnData,
    phase: PhaseDefinition,
    answer: InterviewerAnswer,
  ): Promise<void> {
    const criteria = new Set(phase.criteria.map((criterion) => criterion.key));
    const notes = turn.liveNotes ? answer.notes.filter((note) => criteria.has(note.criterion)) : [];
    if (notes.length > 0) {
      const observations = await this.sessions.saveObservations(sessionId, turn.phase.id, notes);
      for (const observation of observations) this.bus.publish(sessionId, { type: 'observation:new', payload: observation });
    }
    const covered = coveredExpectedTopics(turn.task.expectedTopics, answer.coveredTopics);
    if (covered.length > 0) await this.sessions.addCoveredTopics(sessionId, covered);
  }

  private setThinking(sessionId: string, active: boolean): void {
    if (this.thinking.has(sessionId) === active) return;
    if (active) this.thinking.add(sessionId);
    else this.thinking.delete(sessionId);
    this.bus.publish(sessionId, { type: 'agent:thinking', payload: { active } });
  }
}
