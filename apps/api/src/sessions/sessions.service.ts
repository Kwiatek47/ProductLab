import { ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Cache } from '../cache/cache';
import { availableTasksCacheKey, CacheGroup, progressCacheKey } from '../cache/cache-keys';
import { CatalogService } from '../catalog/catalog.service';
import { DEFINITION_VERSION, findMode, findPhase, totalSeconds } from '../catalog/definitions';
import { Clock } from '../common/clock';
import type { EvaluationInput } from '../evaluation/evaluator';
import type { Language, MessageSource, Prisma, SessionStatus } from '../generated/prisma/client';
import type { TurnData } from '../harness/interview-sessions';
import type { InterviewerNote } from '../harness/interviewer';
import type { LiveDeadline } from '../harness/session-lifecycle';
import type { PublicUser } from '../users/users.service';
import { PrismaService } from '../prisma/prisma.service';
import { Board, EMPTY_BOARD } from './board';
import { AcceptedBoard, BoardsService } from './boards.service';
import { CoveredTopicsStore } from './covered-topics.store';
import { ObservationView, RequirementView, toObservationView, toRequirementView } from './requirement-views';
import { CreateSessionDto } from './sessions.dto';
import { LiveSessionState, SessionStateStore } from './session-state.store';
import {
  MessageView,
  PhaseState,
  SessionDetails,
  SessionState,
  SessionSummary,
  SessionWithTaskAndPhases,
  toMessageView,
  toPhaseState,
  toPhaseView,
  toSessionState,
  toSessionSummary,
} from './session-views';

/** After a declined proposal, the next one comes at the earliest this much later (spec 005/R14). */
export const PROPOSAL_PAUSE_MS = 3 * 60_000;

/** The phase that `startNextPhase` started. */
export interface StartedPhase {
  phase: PhaseState;
  /** False when the started phase is the last one: it gets no proposal. */
  hasNextPhase: boolean;
}

/** A user has at most one session in these statuses (spec 003/R5). */
export const ACTIVE_STATUSES = ['CREATED', 'IN_PROGRESS'] as const;

/**
 * Sessions: creation, ownership, status and everything a session produces.
 * The only module that reads and writes session data (architecture.md, "Rules").
 */
@Injectable()
export class SessionsService {
  private readonly logger = new Logger(SessionsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly catalog: CatalogService,
    private readonly liveStates: SessionStateStore,
    private readonly clock: Clock,
    private readonly boards: BoardsService,
    private readonly coveredTopics: CoveredTopicsStore,
    private readonly cache: Cache,
  ) {}

  /** Creates a session on a random task with one phase row per phase of the mode (spec 003/R1, R3, R5, R6). */
  async create(user: PublicUser, dto: CreateSessionDto): Promise<SessionSummary> {
    const mode = findMode(dto.mode);
    if (!mode) throw new NotFoundException('Unknown mode');

    const session = await this.prisma.$transaction(async (tx) => {
      // Locks the user row, so two parallel requests cannot both create an active session.
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id} FOR UPDATE`;
      const active = await tx.session.findFirst({
        where: { userId: user.id, status: { in: [...ACTIVE_STATUSES] } },
        select: { id: true },
      });
      if (active) {
        throw new ConflictException({ message: 'An active session exists', activeSessionId: active.id });
      }
      // The task reads run on the transaction connection: a second pool connection could deadlock under load.
      const task = dto.taskId
        ? await this.catalog.chosenTask(dto.taskId, mode.key, tx)
        : await this.catalog.drawTask(user.id, mode.key, dto.level, tx);
      if (!task) throw new NotFoundException('no task');
      return tx.session.create({
        data: {
          userId: user.id,
          taskId: task.id,
          mode: mode.key,
          level: task.level,
          language: dto.language ?? user.defaultLanguage,
          liveNotes: dto.liveNotes ?? true,
          definitionVersion: DEFINITION_VERSION,
          phases: { create: mode.phases.map((phase, order) => ({ order, phaseKey: phase.key })) },
          // Not released yet: no phase and no release time (spec 003/R4).
          requirements: { create: this.catalog.plannedRequirementsFor(task).map((text) => ({ text })) },
        },
        include: { task: true, phases: true },
      });
    });
    // The new session changes the own task status and the admin session count (spec 002/R9).
    await this.deleteCache(user.id, availableTasksCacheKey(user.id));
    return toSessionSummary(session);
  }

  /**
   * Deletes an own session with everything below it: "Wróć" in the brief
   * (spec 003/R7, with `onlyStatus` CREATED) and the delete from the history
   * (spec 008/R3). A session IN_PROGRESS, or not in `onlyStatus`, gives 409;
   * another user's session 404. An evaluation that runs keeps no result,
   * because it writes only while the session exists.
   */
  async delete(userId: string, sessionId: string, onlyStatus?: 'CREATED'): Promise<void> {
    // One statement: PostgreSQL checks the status again after a parallel end or start releases the row.
    const { count } = await this.prisma.session.deleteMany({
      where: { id: sessionId, userId, status: onlyStatus ?? { not: 'IN_PROGRESS' } },
    });
    if (count > 0) {
      // The rows are gone, so a Redis error must not fail the request: every live key and cache entry expires anyway.
      // A session that is not in progress has no live state; this removes a key left by a racing write.
      await this.forgetLiveStates([sessionId]).catch((error: unknown) =>
        this.logger.warn(`Live state of deleted session ${sessionId} stays until it expires: ${String(error)}`),
      );
      // A delete changes the progress and the task list of the user (spec 008/R5, 002/R9).
      await this.deleteCache(userId, progressCacheKey(userId), availableTasksCacheKey(userId));
      return;
    }
    await this.assertOwner(userId, sessionId);
    throw new ConflictException(onlyStatus ? `The session is not ${onlyStatus}` : 'A session in progress cannot be deleted');
  }

  /**
   * Deletes the user's cache entries and the admin task lists after a session change.
   * The change is stored already, so a cache error must not answer 500; the entries expire within 10 minutes anyway.
   */
  private async deleteCache(userId: string, ...keys: string[]): Promise<void> {
    await Promise.all([this.cache.delete(...keys), this.cache.deleteGroup(CacheGroup.adminTasks)]).catch((error: unknown) => {
      this.logger.error(`Cache of user ${userId} not deleted: ${error instanceof Error ? error.message : String(error)}`);
    });
  }

  /** Deletes the live state (board, deadlines, speaker switch, covered topics) of sessions that ended or no longer exist (spec 001/R9, 005/R17). */
  async forgetLiveStates(sessionIds: string[]): Promise<void> {
    await Promise.all(
      sessionIds.flatMap((sessionId) => [
        this.liveStates.delete(sessionId),
        this.boards.forget(sessionId),
        this.coveredTopics.delete(sessionId),
      ]),
    );
  }

  /** Throws 404 when the session does not exist or belongs to another user. */
  async assertOwner(userId: string, sessionId: string): Promise<void> {
    const session = await this.prisma.session.findFirst({
      where: { id: sessionId, userId },
      select: { id: true },
    });
    if (!session) throw new NotFoundException('Session not found');
  }

  /** Full state of an own session (spec 005/R1). 404 for another user's session. */
  async getState(userId: string, sessionId: string): Promise<SessionState> {
    const session = await this.findOwnWithTaskAndPhases(userId, sessionId);
    // The live boards in Redis are newer than PostgreSQL (spec 004/R6, R7).
    const boards = await this.boards.boardsOf(sessionId, session.phases);
    const phases = session.phases.map((phase) => {
      const live = boards.get(phase.id);
      return live ? { ...phase, board: live.board as unknown as typeof phase.board, boardVersion: live.version } : phase;
    });
    const proposed = await this.liveStates.pendingPhase(sessionId);
    const nextPhase = session.phases.find((phase) => phase.id === proposed);
    return {
      ...toSessionState({ ...session, phases }, await this.messagesOf(sessionId), false),
      requirements: await this.releasedRequirementsOf(sessionId),
      observations: await this.observationsOf(sessionId),
      pendingPhaseProposal: nextPhase && session.status === 'IN_PROGRESS' ? { nextPhase: toPhaseView(nextPhase) } : null,
    };
  }

  /**
   * Details of an own session for the history (spec 008/R2): task without
   * hidden notes, phases with boards, messages, released requirements and
   * live notes. 404 for another user's session (spec 008/R6).
   */
  async details(userId: string, sessionId: string): Promise<SessionDetails> {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { agentThinking, pendingPhaseProposal, ...details } = await this.getState(userId, sessionId);
    return details;
  }

  /**
   * Starts the conversation (spec 005/R2): IN_PROGRESS, the first phase
   * starts, the deadline is now plus the sum of the phase limits.
   * Only a CREATED session can start (409).
   */
  async start(userId: string, sessionId: string): Promise<SessionState> {
    const session = await this.findOwnWithTaskAndPhases(userId, sessionId);
    const mode = findMode(session.mode);
    const first = session.phases.find((phase) => phase.order === 0);
    const firstDefinition = first && findPhase(first.phaseKey);
    if (!mode || !first || !firstDefinition) throw new Error(`Session ${sessionId} has no valid definition`);

    const now = this.clock.now();
    const deadlineAt = now + totalSeconds(mode) * 1000;
    const phaseEndsAt = now + firstDefinition.timeLimitSeconds * 1000;
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.session.updateMany({
        where: { id: sessionId, status: 'CREATED' },
        data: { status: 'IN_PROGRESS', startedAt: new Date(now), deadlineAt: new Date(deadlineAt) },
      });
      if (count === 0) throw new ConflictException('Session is not CREATED');
      await tx.sessionPhase.update({
        where: { id: first.id },
        data: { status: 'ACTIVE', startedAt: new Date(now), endsAt: new Date(phaseEndsAt) },
      });
    });
    await this.liveStates.save({
      sessionId,
      currentPhaseId: first.id,
      currentPhaseOrder: first.order,
      phaseEndsAt,
      deadlineAt,
    });
    return this.getState(userId, sessionId);
  }

  /**
   * Stores a message of the user in the current phase (spec 005/R3, R19).
   * `VOICE` marks the text of a recording (spec 006/R2). Only IN_PROGRESS (409).
   */
  async addUserMessage(
    userId: string,
    sessionId: string,
    text: string,
    source: MessageSource = 'TEXT',
  ): Promise<MessageView> {
    const session = await this.findOwnWithTaskAndPhases(userId, sessionId);
    // The row lock orders the insert against endSession: a message is either
    // counted by the end or rejected (spec 005/R17).
    return this.prisma.$transaction(async (tx) => {
      if ((await lockSession(tx, sessionId)) !== 'IN_PROGRESS') {
        throw new ConflictException('Session is not in progress');
      }
      const live = await this.liveState(session);
      return this.saveMessage(live.currentPhaseId, 'USER', text, source, tx);
    });
  }

  /**
   * Stores a board change of the owner (spec 004/R3, R4): only for the
   * current phase of an IN_PROGRESS session (409), only the next version.
   */
  async updateBoard(
    userId: string,
    sessionId: string,
    phaseId: string,
    version: number,
    board: Board,
  ): Promise<AcceptedBoard> {
    const session = await this.findOwnWithTaskAndPhases(userId, sessionId);
    if (session.status !== 'IN_PROGRESS') throw new ConflictException('Session is not in progress');
    const live = await this.liveState(session);
    const phase = session.phases.find((candidate) => candidate.id === phaseId);
    if (!phase || phase.id !== live.currentPhaseId) throw new ConflictException('Phase is not the current phase');
    return this.boards.accept(sessionId, phase, version, board);
  }

  /** The language of an own session in progress: 404 for another user's session, 409 when not in progress. */
  async languageOfRunning(userId: string, sessionId: string): Promise<Language> {
    const session = await this.prisma.session.findFirst({
      where: { id: sessionId, userId },
      select: { status: true, language: true },
    });
    if (!session) throw new NotFoundException('Session not found');
    if (session.status !== 'IN_PROGRESS') throw new ConflictException('Session is not in progress');
    return session.language;
  }

  /**
   * The speaker switch and the language of the agent voice (spec 006/R8).
   * The switch is on unless the user turned it off in the live state.
   */
  async agentVoice(sessionId: string): Promise<{ enabled: boolean; language: Language } | undefined> {
    // The speaker switch is read at once, so a later switch change cannot overtake this read.
    const [session, enabled] = await Promise.all([
      this.prisma.session.findUnique({ where: { id: sessionId }, select: { language: true } }),
      this.liveStates.getVoiceOutput(sessionId),
    ]);
    if (!session) return undefined;
    return { enabled: enabled ?? true, language: session.language };
  }

  /** Turns the agent voice on or off for an own session in progress (spec 006/R8). */
  async setVoiceOutput(userId: string, sessionId: string, enabled: boolean): Promise<void> {
    await this.languageOfRunning(userId, sessionId);
    await this.liveStates.saveVoiceOutput(sessionId, enabled);
    // The session may have ended or been deleted during the write: never leave its key behind.
    const after = await this.prisma.session.findUnique({ where: { id: sessionId }, select: { status: true } });
    if (after?.status !== 'IN_PROGRESS') {
      await this.liveStates.delete(sessionId);
      throw new ConflictException('Session is not in progress');
    }
  }

  /** Stores an agent message (spec 005/R19). Used by the harness. */
  saveAgentMessage(_sessionId: string, phaseId: string, text: string): Promise<MessageView> {
    return this.saveMessage(phaseId, 'AGENT', text);
  }

  /** What the harness needs for one turn. Undefined unless the session is in progress. */
  async loadTurn(sessionId: string): Promise<TurnData | undefined> {
    const session = await this.prisma.session.findUnique({
      where: { id: sessionId },
      // A stable order: requirement k of n is released k-th (spec 005/R11).
      include: { task: true, phases: true, requirements: { orderBy: { id: 'asc' } } },
    });
    if (session?.status !== 'IN_PROGRESS' || !session.startedAt) return undefined;
    const live = await this.liveState(session);
    const phase = session.phases.find((candidate) => candidate.id === live.currentPhaseId);
    if (!phase) throw new Error(`Session ${sessionId} has no phase ${live.currentPhaseId}`);
    const messages = await this.messagesOf(sessionId);
    const ordered = [...session.phases].sort((a, b) => a.order - b.order);
    const earlier = ordered.filter((candidate) => candidate.order < phase.order);
    const boards = await this.boards.boardsOf(sessionId, [...earlier, phase]);
    const board = boards.get(phase.id)?.board ?? EMPTY_BOARD;
    const next = ordered.find((candidate) => candidate.order > phase.order);
    return {
      sessionId,
      status: session.status,
      language: session.language,
      level: session.level,
      liveNotes: session.liveNotes,
      task: { title: session.task.title, text: session.task.text, expectedTopics: session.task.expectedTopics },
      phase: { id: phase.id, key: phase.phaseKey },
      startedAt: session.startedAt.getTime(),
      phaseEndsAt: live.phaseEndsAt,
      deadlineAt: live.deadlineAt,
      requirements: session.requirements.map((requirement) => ({
        id: requirement.id,
        text: requirement.text,
        released: requirement.releasedAt !== null,
      })),
      coveredTopics: await this.coveredTopics.get(sessionId),
      board,
      messages: messages.map((message) => ({ role: message.role, text: message.text })),
      nextPhase: next && toPhaseView(next),
      pendingPhaseProposal: (await this.liveStates.pendingPhase(sessionId)) !== undefined,
      nextProposalAt: await this.liveStates.nextProposalAt(sessionId),
      earlierBoards: earlier.map((candidate) => ({
        phaseName: toPhaseView(candidate).name,
        board: readableBoard(boards.get(candidate.id)?.board),
      })),
      awaitsPhaseIntro:
        phase.order > 0 && !messages.some((message) => message.sessionPhaseId === phase.id && message.role === 'AGENT'),
    };
  }

  /** Stores a proposal of the next phase (spec 005/R13). Used by the harness. */
  async proposePhase(sessionId: string, nextPhaseId: string): Promise<boolean> {
    if (!(await this.liveStates.proposePhase(sessionId, nextPhaseId))) return false;
    // The session may have ended or been deleted during the turn: never leave its proposal behind.
    const session = await this.prisma.session.findUnique({ where: { id: sessionId }, select: { status: true } });
    if (session?.status === 'IN_PROGRESS') return true;
    await this.liveStates.takePendingPhase(sessionId);
    return false;
  }

  /**
   * Takes the waiting proposal of an own session in progress, so the phase
   * can change (spec 005/R14), and returns the proposed phase id. Only one
   * answer can take it. 404 for another user's session, 409 when the session
   * is not in progress or no proposal waits.
   */
  async acceptPhaseProposal(userId: string, sessionId: string): Promise<string> {
    await this.languageOfRunning(userId, sessionId);
    const nextPhaseId = await this.liveStates.takePendingPhase(sessionId);
    if (!nextPhaseId) throw new ConflictException('No phase change proposal');
    return nextPhaseId;
  }

  /**
   * Declines the waiting proposal (spec 005/R14): the next proposal comes at
   * the earliest 3 minutes later. Returns when the phase timer should try
   * again: that time, or the phase end when it is later.
   */
  async declinePhaseProposal(userId: string, sessionId: string): Promise<number> {
    const session = await this.findOwnWithTaskAndPhases(userId, sessionId);
    if (session.status !== 'IN_PROGRESS') throw new ConflictException('Session is not in progress');
    if (!(await this.liveStates.takePendingPhase(sessionId))) throw new ConflictException('No phase change proposal');
    const nextProposalAt = this.clock.now() + PROPOSAL_PAUSE_MS;
    await this.liveStates.saveNextProposalAt(sessionId, nextProposalAt);
    const live = await this.liveState(session);
    return Math.max(nextProposalAt, live.phaseEndsAt);
  }

  /**
   * Moves a session in progress to its next phase (spec 005/R14, 004/R6):
   * the live boards are saved first, the current phase ends (DONE), the next
   * one starts with its own time limit, at most until the session deadline.
   * Undefined when the session is not in progress or has no next phase.
   */
  async startNextPhase(sessionId: string): Promise<StartedPhase | undefined> {
    await this.boards.saveBoards(sessionId);
    const now = this.clock.now();
    // The live state before the change, put back when the transaction fails after it was replaced.
    let previous: LiveSessionState | undefined;
    const started = await this.prisma
      .$transaction(async (tx) => {
        if ((await lockSession(tx, sessionId)) !== 'IN_PROGRESS') return undefined;
        const session = await tx.session.findUniqueOrThrow({ where: { id: sessionId }, include: { phases: true } });
        const ordered = [...session.phases].sort((a, b) => a.order - b.order);
        const current = ordered.find((phase) => phase.status === 'ACTIVE');
        const next = current && ordered.find((phase) => phase.order === current.order + 1);
        const definition = next && findPhase(next.phaseKey);
        if (!current?.endsAt || !next || !definition || !session.deadlineAt) return undefined;
        const deadlineAt = session.deadlineAt.getTime();
        previous = (await this.liveStates.get(sessionId)) ?? {
          sessionId,
          currentPhaseId: current.id,
          currentPhaseOrder: current.order,
          phaseEndsAt: current.endsAt.getTime(),
          deadlineAt,
        };
        const endsAt = Math.min(now + definition.timeLimitSeconds * 1000, deadlineAt);
        await tx.sessionPhase.update({ where: { id: current.id }, data: { status: 'DONE', endedAt: new Date(now) } });
        const phase = await tx.sessionPhase.update({
          where: { id: next.id },
          data: { status: 'ACTIVE', startedAt: new Date(now), endsAt: new Date(endsAt) },
        });
        // Still under the row lock: a message that waits for the lock (addUserMessage)
        // reads the new current phase from the live state after the commit.
        await this.liveStates.save({ sessionId, currentPhaseId: phase.id, currentPhaseOrder: phase.order, phaseEndsAt: endsAt, deadlineAt });
        // A new phase starts without a pause after a decline and without a proposal. Inside the
        // transaction, so a failure here keeps the old phase and the caller can offer the proposal again.
        await this.liveStates.saveNextProposalAt(sessionId, undefined);
        await this.liveStates.takePendingPhase(sessionId);
        return { phase, hasNextPhase: ordered.some((candidate) => candidate.order > next.order) };
      })
      .catch(async (error: unknown) => {
        if (previous) await this.liveStates.save(previous);
        throw error;
      });
    if (!started) return undefined;
    return { phase: toPhaseState(started.phase), hasNextPhase: started.hasNextPhase };
  }

  /** Releases a planned requirement of the session in the phase, now (spec 005/R11). Used by the harness. */
  async releaseRequirement(sessionId: string, requirementId: string, phaseId: string): Promise<RequirementView | undefined> {
    const { count } = await this.prisma.requirement.updateMany({
      // The phase must belong to the same session.
      where: { id: requirementId, sessionId, releasedAt: null, session: { phases: { some: { id: phaseId } } } },
      data: { sessionPhaseId: phaseId, releasedAt: new Date(this.clock.now()) },
    });
    if (count === 0) return undefined;
    return toRequirementView(await this.prisma.requirement.findUniqueOrThrow({ where: { id: requirementId } }));
  }

  /** Stores live notes in the phase, in order (spec 005/R12, R19). Used by the harness. */
  async saveObservations(sessionId: string, phaseId: string, notes: InterviewerNote[]): Promise<ObservationView[]> {
    const phase = await this.prisma.sessionPhase.findFirst({ where: { id: phaseId, sessionId }, select: { id: true } });
    if (!phase) throw new Error(`Phase ${phaseId} is not a phase of session ${sessionId}`);
    const createdAt = new Date(this.clock.now());
    const stored = await this.prisma.$transaction(
      notes.map((note) =>
        this.prisma.observation.create({
          data: { sessionPhaseId: phaseId, criterionKey: note.criterion, sentiment: note.sentiment, text: note.text, createdAt },
          include: { sessionPhase: { select: { phaseKey: true } } },
        }),
      ),
    );
    return stored.map((observation) => toObservationView(observation, observation.sessionPhase.phaseKey));
  }

  /** Keeps expected topics the interviewer reported as covered (spec 005/R6). Used by the harness. */
  async addCoveredTopics(sessionId: string, topics: string[]): Promise<void> {
    await this.coveredTopics.add(sessionId, topics);
    // The session may have ended or been deleted during the turn: never leave its topics behind.
    const session = await this.prisma.session.findUnique({ where: { id: sessionId }, select: { status: true } });
    if (session?.status !== 'IN_PROGRESS') await this.coveredTopics.delete(sessionId);
  }

  /**
   * Ends a session in progress (spec 005/R17): the active phase ends, the
   * status becomes EVALUATING, or ABANDONED when there is no user message
   * and no board element. Undefined when the session is not in progress.
   * The live boards are saved first, so a board element counts (spec 004/R6).
   */
  async endSession(sessionId: string): Promise<SessionStatus | undefined> {
    await this.boards.saveBoards(sessionId);
    const endedAt = new Date(this.clock.now());
    const status = await this.prisma.$transaction(async (tx) => {
      if ((await lockSession(tx, sessionId)) !== 'IN_PROGRESS') return undefined;
      const session = await tx.session.findUniqueOrThrow({ where: { id: sessionId }, include: { phases: true } });
      const userMessages = await tx.message.count({ where: { role: 'USER', sessionPhase: { sessionId } } });
      const hasBoardElement = session.phases.some((phase) => hasNodes(phase.board));
      const status: SessionStatus = userMessages === 0 && !hasBoardElement ? 'ABANDONED' : 'EVALUATING';
      await tx.session.update({ where: { id: sessionId }, data: { status, endedAt } });
      await tx.sessionPhase.updateMany({ where: { sessionId, status: 'ACTIVE' }, data: { status: 'DONE', endedAt } });
      return status;
    });
    if (status) await this.forgetLiveStates([sessionId]);
    return status;
  }

  /**
   * What the evaluator reads of an EVALUATING session (spec 007/R2): the
   * phases that ran with their final boards (saved at the end) and their
   * conversations, the task with hidden notes and the released requirements.
   * Never the live notes. Undefined for another status or a deleted session.
   */
  async evaluationInput(sessionId: string): Promise<EvaluationInput | undefined> {
    const session = await this.prisma.session.findUnique({
      where: { id: sessionId },
      include: {
        task: true,
        phases: { where: { startedAt: { not: null } }, orderBy: { order: 'asc' } },
        requirements: { where: { releasedAt: { not: null } }, orderBy: [{ releasedAt: 'asc' }, { id: 'asc' }] },
      },
    });
    if (session?.status !== 'EVALUATING') return undefined;
    const messages = await this.messagesOf(sessionId);
    return {
      sessionId,
      language: session.language,
      level: session.level,
      task: { title: session.task.title, text: session.task.text, expectedTopics: session.task.expectedTopics },
      requirements: session.requirements.map((requirement) => requirement.text),
      phases: session.phases.map((phase) => ({
        key: phase.phaseKey,
        board: readableBoard(phase.board),
        messages: messages
          .filter((message) => message.sessionPhaseId === phase.id)
          .map((message) => ({ role: message.role, text: message.text })),
      })),
    };
  }

  /**
   * Sets an own EVALUATION_FAILED session back to EVALUATING for the retry (spec 007/R8).
   * One statement, so of two retries at the same time only one wins: the other gets 409.
   * Another user's session gives 404.
   */
  async retryEvaluation(userId: string, sessionId: string): Promise<void> {
    const { count } = await this.prisma.session.updateMany({
      where: { id: sessionId, userId, status: 'EVALUATION_FAILED' },
      data: { status: 'EVALUATING' },
    });
    if (count > 0) return;
    await this.assertOwner(userId, sessionId);
    throw new ConflictException('Only a failed evaluation can be retried');
  }

  /** Ids of the sessions that wait for their evaluation, for example after a restart (spec 007/R10). */
  async evaluatingSessionIds(): Promise<string[]> {
    const sessions = await this.prisma.session.findMany({ where: { status: 'EVALUATING' }, select: { id: true } });
    return sessions.map(({ id }) => id);
  }

  /** Deadlines of all sessions in progress: from Redis, or from PostgreSQL when Redis lost them (spec 005/R18). */
  async liveDeadlines(): Promise<LiveDeadline[]> {
    const sessions = await this.prisma.session.findMany({
      where: { status: 'IN_PROGRESS', deadlineAt: { not: null } },
      select: { id: true, deadlineAt: true, phases: { select: { order: true, status: true, endsAt: true } } },
    });
    const deadlines: LiveDeadline[] = [];
    for (const { id, deadlineAt, phases } of sessions) {
      const live = await this.liveStates.get(id);
      const fallback = deadlineAt?.getTime();
      const at = live?.deadlineAt ?? fallback;
      if (at === undefined) continue;
      const active = phases.find((phase) => phase.status === 'ACTIVE');
      const order = live?.currentPhaseOrder ?? active?.order;
      const phaseEndsAt = live?.phaseEndsAt ?? active?.endsAt?.getTime();
      // The last phase gets no proposal, so it needs no phase timer (spec 005/R13).
      const hasNextPhase = order !== undefined && phases.some((phase) => phase.order > order);
      deadlines.push(
        hasNextPhase && phaseEndsAt !== undefined ? { sessionId: id, deadlineAt: at, phaseEndsAt } : { sessionId: id, deadlineAt: at },
      );
    }
    return deadlines;
  }

  /** Live state from Redis. Rebuilt from PostgreSQL when Redis lost it (architecture.md, "Session resume"). */
  private async liveState(session: SessionWithTaskAndPhases): Promise<LiveSessionState> {
    const stored = await this.liveStates.get(session.id);
    if (stored) return stored;
    const active = session.phases.find((phase) => phase.status === 'ACTIVE');
    if (!active?.endsAt || !session.deadlineAt) throw new Error(`Session ${session.id} has no active phase`);
    const rebuilt: LiveSessionState = {
      sessionId: session.id,
      currentPhaseId: active.id,
      currentPhaseOrder: active.order,
      phaseEndsAt: active.endsAt.getTime(),
      deadlineAt: session.deadlineAt.getTime(),
    };
    await this.liveStates.save(rebuilt);
    // An account delete may have removed the session after it was read (spec 001/R9): never leave its state behind.
    if (!(await this.prisma.session.findUnique({ where: { id: session.id }, select: { id: true } }))) {
      await this.liveStates.delete(session.id);
      throw new NotFoundException('Session not found');
    }
    return rebuilt;
  }

  private async saveMessage(
    phaseId: string,
    role: 'USER' | 'AGENT',
    text: string,
    source: MessageSource = 'TEXT',
    db: Prisma.TransactionClient = this.prisma,
  ): Promise<MessageView> {
    const message = await db.message.create({
      data: { sessionPhaseId: phaseId, role, source, text, createdAt: new Date(this.clock.now()) },
    });
    return toMessageView(message);
  }

  private async releasedRequirementsOf(sessionId: string): Promise<RequirementView[]> {
    const released = await this.prisma.requirement.findMany({
      where: { sessionId, releasedAt: { not: null } },
      orderBy: [{ releasedAt: 'asc' }, { id: 'asc' }],
    });
    return released.flatMap((requirement) => toRequirementView(requirement) ?? []);
  }

  private async observationsOf(sessionId: string): Promise<ObservationView[]> {
    const observations = await this.prisma.observation.findMany({
      where: { sessionPhase: { sessionId } },
      orderBy: { seq: 'asc' },
      include: { sessionPhase: { select: { phaseKey: true } } },
    });
    return observations.map((observation) => toObservationView(observation, observation.sessionPhase.phaseKey));
  }

  private messagesOf(sessionId: string) {
    return this.prisma.message.findMany({ where: { sessionPhase: { sessionId } }, orderBy: { seq: 'asc' } });
  }

  private async findOwnWithTaskAndPhases(userId: string, sessionId: string): Promise<SessionWithTaskAndPhases> {
    const session = await this.prisma.session.findFirst({
      where: { id: sessionId, userId },
      include: { task: true, phases: true },
    });
    if (!session) throw new NotFoundException('Session not found');
    return session;
  }
}

/** Locks the session row until the transaction ends. Returns its status, undefined when it does not exist. */
async function lockSession(tx: Prisma.TransactionClient, sessionId: string): Promise<string | undefined> {
  const rows = await tx.$queryRaw<{ status: string }[]>`SELECT status FROM "Session" WHERE id = ${sessionId} FOR UPDATE`;
  return rows[0]?.status;
}

/**
 * A stored board for reading: nodes without data get empty data. Every board
 * written through `board:update` is valid; this keeps an older or hand made
 * document from breaking the evaluation. The translator reads a missing text as empty.
 */
function readableBoard(stored: unknown): Board {
  const board = stored as Partial<Board> | null;
  return {
    nodes: (board?.nodes ?? []).map((node) => ({ ...node, data: { ...node.data } })),
    edges: board?.edges ?? [],
  };
}

/** True when a stored board (React Flow nodes and edges) has at least one element. */
function hasNodes(board: unknown): boolean {
  if (typeof board !== 'object' || board === null || !('nodes' in board)) return false;
  return Array.isArray(board.nodes) && board.nodes.length > 0;
}
