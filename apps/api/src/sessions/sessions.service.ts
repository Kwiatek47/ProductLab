import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { CatalogService } from '../catalog/catalog.service';
import { DEFINITION_VERSION, findMode, findPhase, totalSeconds } from '../catalog/definitions';
import { Clock } from '../common/clock';
import type { Language, MessageSource } from '../generated/prisma/client';
import type { TurnData } from '../harness/interview-sessions';
import type { PublicUser } from '../users/users.service';
import { PrismaService } from '../prisma/prisma.service';
import { CreateSessionDto } from './sessions.dto';
import { LiveSessionState, SessionStateStore } from './session-state.store';
import {
  MessageView,
  SessionState,
  SessionSummary,
  SessionWithTaskAndPhases,
  toMessageView,
  toSessionState,
  toSessionSummary,
} from './session-views';

/** A user has at most one session in these statuses (spec 003/R5). */
export const ACTIVE_STATUSES = ['CREATED', 'IN_PROGRESS'] as const;

/**
 * Sessions: creation, ownership, status and everything a session produces.
 * The only module that reads and writes session data (architecture.md, "Rules").
 */
@Injectable()
export class SessionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly catalog: CatalogService,
    private readonly liveStates: SessionStateStore,
    private readonly clock: Clock,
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
      // The draw runs on the transaction connection: a second pool connection could deadlock under load.
      const task = await this.catalog.drawTask(user.id, mode.key, dto.level, tx);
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
        },
        include: { task: true, phases: true },
      });
    });
    return toSessionSummary(session);
  }

  /**
   * Deletes an own CREATED session with everything it produced (spec 003/R7):
   * "Wróć" in the brief. Other statuses give 409; the history delete comes
   * with T19. Another user's session gives 404.
   */
  async delete(userId: string, sessionId: string): Promise<void> {
    const { count } = await this.prisma.session.deleteMany({
      where: { id: sessionId, userId, status: 'CREATED' },
    });
    if (count > 0) return;
    await this.assertOwner(userId, sessionId);
    throw new ConflictException('Only a CREATED session can be deleted');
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
    return toSessionState(session, await this.messagesOf(sessionId), false);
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
    if (session.status !== 'IN_PROGRESS') throw new ConflictException('Session is not in progress');
    const live = await this.liveState(session);
    return this.saveMessage(live.currentPhaseId, 'USER', text, source);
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
    const session = await this.prisma.session.findUnique({ where: { id: sessionId }, select: { language: true } });
    if (!session) return undefined;
    const live = await this.liveStates.get(sessionId);
    return { enabled: live?.voiceOutput ?? true, language: session.language };
  }

  /** Turns the agent voice on or off for an own session in progress (spec 006/R8). */
  async setVoiceOutput(userId: string, sessionId: string, enabled: boolean): Promise<void> {
    const session = await this.findOwnWithTaskAndPhases(userId, sessionId);
    if (session.status !== 'IN_PROGRESS') throw new ConflictException('Session is not in progress');
    const live = await this.liveState(session);
    await this.liveStates.save({ ...live, voiceOutput: enabled });
  }

  /** Stores an agent message (spec 005/R19). Used by the harness. */
  saveAgentMessage(_sessionId: string, phaseId: string, text: string): Promise<MessageView> {
    return this.saveMessage(phaseId, 'AGENT', text);
  }

  /** What the harness needs for one turn. Undefined unless the session is in progress. */
  async loadTurn(sessionId: string): Promise<TurnData | undefined> {
    const session = await this.prisma.session.findUnique({
      where: { id: sessionId },
      include: { task: true, phases: true },
    });
    if (session?.status !== 'IN_PROGRESS') return undefined;
    const live = await this.liveState(session);
    const phase = session.phases.find((candidate) => candidate.id === live.currentPhaseId);
    if (!phase) throw new Error(`Session ${sessionId} has no phase ${live.currentPhaseId}`);
    const messages = await this.messagesOf(sessionId);
    return {
      sessionId,
      status: session.status,
      language: session.language,
      level: session.level,
      liveNotes: session.liveNotes,
      task: { title: session.task.title, text: session.task.text, expectedTopics: session.task.expectedTopics },
      phase: { id: phase.id, key: phase.phaseKey },
      phaseEndsAt: live.phaseEndsAt,
      deadlineAt: live.deadlineAt,
      messages: messages.map((message) => ({ role: message.role, text: message.text })),
    };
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
    return rebuilt;
  }

  private async saveMessage(
    phaseId: string,
    role: 'USER' | 'AGENT',
    text: string,
    source: MessageSource = 'TEXT',
  ): Promise<MessageView> {
    const message = await this.prisma.message.create({
      data: { sessionPhaseId: phaseId, role, source, text, createdAt: new Date(this.clock.now()) },
    });
    return toMessageView(message);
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
