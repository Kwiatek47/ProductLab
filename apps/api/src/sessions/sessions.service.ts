import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { CatalogService } from '../catalog/catalog.service';
import { DEFINITION_VERSION, findMode } from '../catalog/definitions';
import type { PublicUser } from '../users/users.service';
import { PrismaService } from '../prisma/prisma.service';
import { CreateSessionDto } from './sessions.dto';
import { SessionSummary, toSessionSummary } from './session-views';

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
      const task = await this.catalog.drawTask(user.id, mode.key, dto.level);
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
   * Deletes an own session with everything it produced (spec 003/R7).
   * A session in progress cannot be deleted (409). Another user's session gives 404.
   */
  async delete(userId: string, sessionId: string): Promise<void> {
    const { count } = await this.prisma.session.deleteMany({
      where: { id: sessionId, userId, status: { not: 'IN_PROGRESS' } },
    });
    if (count > 0) return;
    await this.findOwn(userId, sessionId);
    throw new ConflictException('Session is in progress');
  }

  /** Throws 404 when the session does not exist or belongs to another user. */
  private async findOwn(userId: string, sessionId: string): Promise<{ id: string }> {
    const session = await this.prisma.session.findFirst({
      where: { id: sessionId, userId },
      select: { id: true },
    });
    if (!session) throw new NotFoundException('Session not found');
    return session;
  }
}
