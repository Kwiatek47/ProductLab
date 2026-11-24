import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { CatalogService } from '../catalog/catalog.service';
import { DEFINITION_VERSION, findMode, findPhase, totalSeconds } from '../catalog/definitions';
import { Clock } from '../common/clock';
import type { TurnData } from '../harness/interview-sessions';
import type { InterviewerNote } from '../harness/interviewer';
import type { PublicUser } from '../users/users.service';
import { PrismaService } from '../prisma/prisma.service';
import { CoveredTopicsStore } from './covered-topics.store';
import { ObservationView, RequirementView, toObservationView, toRequirementView } from './requirement-views';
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
    private readonly coveredTopics: CoveredTopicsStore,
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
          // Not released yet: no phase and no release time (spec 003/R4).
          requirements: { create: this.catalog.plannedRequirementsFor(task).map((text) => ({ text })) },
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
    return {
      ...toSessionState(session, await this.messagesOf(sessionId), false),
      requirements: await this.releasedRequirementsOf(sessionId),
      observations: await this.observationsOf(sessionId),
    };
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

  /** Stores a text message of the user in the current phase (spec 005/R3, R19). Only IN_PROGRESS (409). */
  async addUserMessage(userId: string, sessionId: string, text: string): Promise<MessageView> {
    const session = await this.findOwnWithTaskAndPhases(userId, sessionId);
    if (session.status !== 'IN_PROGRESS') throw new ConflictException('Session is not in progress');
    const live = await this.liveState(session);
    return this.saveMessage(live.currentPhaseId, 'USER', text);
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
      messages: messages.map((message) => ({ role: message.role, text: message.text })),
    };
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
  addCoveredTopics(sessionId: string, topics: string[]): Promise<void> {
    return this.coveredTopics.add(sessionId, topics);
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

  private async saveMessage(phaseId: string, role: 'USER' | 'AGENT', text: string): Promise<MessageView> {
    const message = await this.prisma.message.create({
      data: { sessionPhaseId: phaseId, role, source: 'TEXT', text, createdAt: new Date(this.clock.now()) },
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
