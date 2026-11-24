import { Injectable } from '@nestjs/common';
import type { Page } from '../common/pagination';
import type { Language, Level, SessionStatus } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { SessionListQuery } from './sessions.dto';

/** An item of GET /api/sessions (spec 008/R1). */
export interface SessionListItem {
  id: string;
  status: SessionStatus;
  mode: string;
  level: Level;
  language: Language;
  createdAt: string;
  task: { id: string; number: number; title: string };
  /** The overall score of the result (spec 007/R4); null without a result. */
  overallScore: number | null;
}

/**
 * The user's own sessions, newest first. The home page asks for
 * `status=CREATED,IN_PROGRESS` to show the active session banner (spec 003/R5).
 */
@Injectable()
export class SessionListService {
  constructor(private readonly prisma: PrismaService) {}

  async list(userId: string, query: SessionListQuery): Promise<Page<SessionListItem>> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const where = { userId, ...(query.status && { status: { in: query.status } }) };
    const [total, sessions] = await this.prisma.$transaction([
      this.prisma.session.count({ where }),
      this.prisma.session.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
        include: {
          task: { select: { id: true, number: true, title: true } },
          evaluation: { select: { overallScore: true } },
        },
      }),
    ]);
    return {
      items: sessions.map((session) => ({
        id: session.id,
        status: session.status,
        mode: session.mode,
        level: session.level,
        language: session.language,
        createdAt: session.createdAt.toISOString(),
        task: session.task,
        overallScore: session.evaluation?.overallScore ?? null,
      })),
      total,
      page,
      limit,
    };
  }
}
