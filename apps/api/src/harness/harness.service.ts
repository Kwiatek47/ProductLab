import { Injectable, Logger } from '@nestjs/common';
import { findPhase, PhaseDefinition } from '../catalog/definitions';
import { Clock } from '../common/clock';
import { Timers } from '../common/timers';
import { EventBus } from '../events/event-bus';
import { LlmClient } from '../llm/llm.client';
import { Board, EMPTY_BOARD } from '../sessions/board';
import { boardChanges, describeBoard } from './board-translator';
import { buildInterviewerRequest } from './context-builder';
import { coveredExpectedTopics, uncoveredTopics } from './covered-topics';
import { interviewHint, isOwnInitiative, TurnTrigger } from './interview-plan';
import { InterviewSessions, PhaseView, TurnData } from './interview-sessions';
import { InterviewerAnswer, Interviewer } from './interviewer';
import { OwnTurnTriggers } from './own-turn-triggers';
import { dueRequirement } from './requirement-release';
import { SessionQueue } from './session-queue';

/**
 * A recording lasts at most 60 seconds (spec 006/R1). After this time the
 * flag is ignored, so a client that never ends a recording cannot block the agent.
 */
const RECORDING_LIMIT_MILLISECONDS = 65_000;

/** An event on the session queue. */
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
  /** Sessions whose user records now, with the start time of the recording. */
  private readonly recordingSince = new Map<string, number>();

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

  /**
   * Puts the event on the session queue. Resolves when the turn ended or was dropped.
   * A turn the user caused starts the silence time again (spec 005/R7).
   */
  handle(sessionId: string, event: HarnessEvent): Promise<void> {
    if (!isOwnInitiative(event.type)) this.ownTurns.userActive(sessionId);
    return this.queue.push(sessionId, event);
  }

  /**
   * The phase timer (spec 005/R7, R13): an own turn at `phaseEndsAt` (ms since
   * the Unix epoch) that proposes the next phase. Undefined cancels it, for
   * example in the last phase, which gets no proposal.
   */
  trackPhase(sessionId: string, phaseEndsAt: number | undefined): void {
    this.ownTurns.phaseEndsAt(sessionId, phaseEndsAt);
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
    this.recordingSince.delete(sessionId);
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
    // True while a due proposal is not stored yet: a failed turn sets the phase timer again.
    let proposalDue = false;
    try {
      const turn = await this.sessions.loadTurn(sessionId);
      if (!turn || turn.status !== 'IN_PROGRESS' || signal.aborted) return;
      const phase = findPhase(turn.phase.key);
      if (!phase) throw new Error(`Unknown phase ${turn.phase.key}`);

      const trigger = effectiveTrigger(event.type, turn);
      // No own turn while the user records (spec 006/R5). The trigger is
      // tried again later; a turn that answers the user still runs.
      if (isOwnInitiative(trigger) && this.isRecording(sessionId)) {
        this.retryOwnTurn(sessionId, trigger);
        return;
      }
      const now = this.clock.now();
      const previous = this.seenBoard(sessionId, turn.phase.id);
      // Code decides the proposal (spec 005/R13): any turn after the phase time proposes the next phase.
      const proposal = phaseProposal(turn, now);
      proposalDue = proposal !== undefined;
      // An own turn with nothing new on the board, for example after a move only, makes no call.
      if (trigger === 'board-change' && !proposal && boardChanges(turn.board, previous).length === 0) return;
      // The phase timer turn only proposes. When it came early, or during the pause after a decline, it waits.
      if (trigger === 'phase-timer' && !proposal) {
        if (turn.nextPhase && !turn.pendingPhaseProposal) {
          const retryAt = Math.max(turn.phaseEndsAt, turn.nextProposalAt);
          if (retryAt > now) this.ownTurns.phaseEndsAt(sessionId, retryAt);
        }
        return;
      }

      const release = dueRequirement({
        now,
        startedAt: turn.startedAt,
        deadlineAt: turn.deadlineAt,
        userMessages: turn.messages.filter((message) => message.role === 'USER').length,
        requirements: turn.requirements,
      });
      const hint = interviewHint({
        trigger,
        phase,
        now,
        phaseEndsAt: turn.phaseEndsAt,
        deadlineAt: turn.deadlineAt,
        newRequirement: release?.text,
        // A task without expected topics gets no topic line.
        uncoveredTopics:
          turn.task.expectedTopics.length > 0 ? uncoveredTopics(turn.task.expectedTopics, turn.coveredTopics) : undefined,
        proposedPhase: proposal?.name,
        nextPhase: nextPhaseIfAllowed(turn, now)?.name,
      });
      this.setThinking(sessionId, true);
      const request = buildInterviewerRequest(turn, phase, hint, describeBoard(turn.board, previous));
      const result = await this.interviewer.ask(request, {
        language: turn.language,
        // The agent always answers a user message and asks a first question (spec 005/R7).
        // After a board change it may stay silent, unless it gives a new requirement
        // (spec 005/R11) or proposes the next phase.
        requireSay: trigger !== 'board-change' || release !== undefined || proposal !== undefined,
        signal,
      });
      // Undefined: a newer event arrived during the call, so this answer is dropped (spec 005/R4).
      if (!result) return;
      // The user started recording during the call: the agent must not speak on its own now (spec 006/R5).
      // A turn that gives a new requirement still runs; the gateway makes no audio during a recording.
      if (isOwnInitiative(trigger) && !release && this.isRecording(sessionId)) {
        proposalDue = false;
        this.retryOwnTurn(sessionId, trigger);
        return;
      }
      if (result.fallback) this.logger.warn(`Session ${sessionId}: the interviewer failed twice, fallback sent`);

      this.seenBoards.set(sessionId, { phaseId: turn.phase.id, board: turn.board });
      // The fallback sentence does not announce the requirement: the next turn releases it.
      if (release && !result.fallback) {
        const requirement = await this.sessions.releaseRequirement(sessionId, release.id, turn.phase.id);
        if (requirement) this.bus.publish(sessionId, { type: 'requirement:new', payload: requirement });
      }
      // An own turn may stay silent; its notes and topics still count.
      if (result.answer.say !== '') {
        const message = await this.sessions.saveAgentMessage(sessionId, turn.phase.id, result.answer.say);
        this.bus.publish(sessionId, { type: 'message:new', payload: message });
      }
      // The interviewer may ask for the next phase; code and the user decide (spec 005/R13).
      const requested = !result.fallback && result.answer.requestPhaseChange ? nextPhaseIfAllowed(turn, now) : undefined;
      const next = proposal ?? requested;
      if (next && (await this.sessions.proposePhase(sessionId, next.id))) {
        this.bus.publish(sessionId, { type: 'phase:proposed', payload: { nextPhase: next } });
      }
      proposalDue = false;
      await this.recordNotesAndTopics(sessionId, turn, phase, result.answer);
    } finally {
      // When aborted, the newer turn runs next and owns the indicator, and proposes when the proposal is still due.
      if (!signal.aborted) this.setThinking(sessionId, false);
      if (proposalDue && !signal.aborted) this.ownTurns.retry(sessionId, 'phase-timer');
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

  /** An own turn that could not run now, for example during a recording, runs later. */
  private retryOwnTurn(sessionId: string, trigger: TurnTrigger): void {
    if (trigger === 'board-change') this.ownTurns.boardChanged(sessionId);
    else if (trigger === 'silence' || trigger === 'phase-timer') this.ownTurns.retry(sessionId, trigger);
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
 * The next phase, when a proposal is allowed now: the current phase is not
 * the last, no proposal waits, and the pause after a decline is over (spec 005/R14).
 */
function nextPhaseIfAllowed(turn: TurnData, now: number): PhaseView | undefined {
  if (!turn.nextPhase || turn.pendingPhaseProposal || now < turn.nextProposalAt) return undefined;
  return turn.nextPhase;
}

/** The next phase, when the phase time is up and a proposal is allowed (spec 005/R13). */
function phaseProposal(turn: TurnData, now: number): PhaseView | undefined {
  return now >= turn.phaseEndsAt ? nextPhaseIfAllowed(turn, now) : undefined;
}

/**
 * What the turn must do. A newer event aborts the running turn, so an own
 * trigger (board change, silence, phase timer) can replace the turn of the
 * first question, of a user message or of a new phase.
 * The newer turn then still asks, answers or introduces (spec 005/R7).
 */
function effectiveTrigger(trigger: TurnTrigger, turn: TurnData): TurnTrigger {
  if (!isOwnInitiative(trigger)) return trigger;
  if (!turn.messages.some((message) => message.role === 'AGENT')) return 'start';
  if (turn.messages.at(-1)?.role === 'USER') return 'user-message';
  if (turn.awaitsPhaseIntro) return 'phase-start';
  return trigger;
}
