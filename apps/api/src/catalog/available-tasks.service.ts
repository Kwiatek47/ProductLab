import { Injectable } from '@nestjs/common';
import { Cache } from '../cache/cache';
import { availableTasksCacheKey, CacheGroup } from '../cache/cache-keys';
import { Page, pageOf, PageQuery } from '../common/pagination';
import type { Level, SessionStatus } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export const OWN_TASK_STATUSES = ['NEW', 'TRIED', 'SOLVED'] as const;
export type OwnTaskStatus = (typeof OWN_TASK_STATUSES)[number];

export interface AvailableTasksFilter extends PageQuery {
  mode?: string;
  level?: Level;
  status?: OwnTaskStatus;
}

/** An item of GET /api/tasks/available (spec 002/R5). Never the hidden notes. */
export interface AvailableTask {
  id: string;
  number: number;
  title: string;
  text: string;
  modes: string[];
  level: Level;
  status: OwnTaskStatus;
  /** Highest overall score of the user's results on the task, or null. */
  bestScore: number | null;
}

/**
 * The active tasks a user can practise, with the user's own status (spec 002/R5).
 * The whole list of a user is cached; filters and pages apply to it (spec 002/R9).
 * A task change, a new session, a session delete and a new result of the user delete the entry.
 */
@Injectable()
export class AvailableTasksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: Cache,
  ) {}

  async list(userId: string, filter: AvailableTasksFilter): Promise<Page<AvailableTask>> {
    const all = await this.cache.remember(availableTasksCacheKey(userId), () => this.load(userId), CacheGroup.availableTasks);
    const items = all.filter(
      (item) =>
        (!filter.level || item.level === filter.level) &&
        (!filter.mode || item.modes.includes(filter.mode)) &&
        (!filter.status || item.status === filter.status),
    );
    return pageOf(items, filter);
  }

  /** Every active task with the user's own status and best score, ordered by task number. */
  private async load(userId: string): Promise<AvailableTask[]> {
    const tasks = await this.prisma.task.findMany({
      where: { archived: false },
      orderBy: { number: 'asc' },
      select: { id: true, number: true, title: true, text: true, modes: true, level: true },
    });
    const sessions = await this.prisma.session.groupBy({
      by: ['taskId', 'status'],
      where: { userId, taskId: { in: tasks.map((task) => task.id) } },
    });
    const statusesByTask = new Map<string, SessionStatus[]>();
    for (const { taskId, status } of sessions) {
      statusesByTask.set(taskId, [...(statusesByTask.get(taskId) ?? []), status]);
    }
    const bestScores = await this.bestScores(userId, tasks.map((task) => task.id));
    return tasks.map((task) => ({
      ...task,
      status: ownStatus(statusesByTask.get(task.id) ?? []),
      bestScore: bestScores.get(task.id) ?? null,
    }));
  }

  /** The highest overall score of the user's results, per task (spec 002/R5). */
  private async bestScores(userId: string, taskIds: string[]): Promise<Map<string, number>> {
    const results = await this.prisma.evaluation.findMany({
      where: { session: { userId, taskId: { in: taskIds } } },
      select: { overallScore: true, session: { select: { taskId: true } } },
    });
    const best = new Map<string, number>();
    for (const { overallScore, session } of results) {
      best.set(session.taskId, Math.max(best.get(session.taskId) ?? 0, overallScore));
    }
    return best;
  }
}

/** NEW: no session. SOLVED: at least one COMPLETED. TRIED: sessions, none COMPLETED. */
function ownStatus(statuses: readonly SessionStatus[]): OwnTaskStatus {
  if (statuses.length === 0) return 'NEW';
  return statuses.includes('COMPLETED') ? 'SOLVED' : 'TRIED';
}
