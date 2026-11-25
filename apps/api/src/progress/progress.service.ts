import { Injectable } from '@nestjs/common';
import { Cache } from '../cache/cache';
import { CacheGroup, progressCacheKey } from '../cache/cache-keys';
import { PrismaService } from '../prisma/prisma.service';
import { calculateProgress, Progress } from './progress';

/**
 * Progress statistics of a user, calculated from their results (spec 008/R4). Read only.
 * Cached per user (R5); a new result and a session delete delete the entry.
 * A task change deletes the entries of all users, because it changes the active task count.
 */
@Injectable()
export class ProgressService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: Cache,
  ) {}

  progressOf(userId: string): Promise<Progress> {
    return this.cache.remember(progressCacheKey(userId), () => this.load(userId), CacheGroup.progress);
  }

  private async load(userId: string): Promise<Progress> {
    const [evaluations, solvedTasks, activeTasks] = await Promise.all([
      this.prisma.evaluation.findMany({
        where: { session: { userId, status: 'COMPLETED' } },
        select: {
          sessionId: true,
          overallScore: true,
          createdAt: true,
          criterionScores: { orderBy: { order: 'asc' }, select: { criterionKey: true, criterionName: true, score: true } },
        },
      }),
      // The same rule as the own task status SOLVED (spec 002/R5): an active task with a COMPLETED session.
      this.prisma.task.count({ where: { archived: false, sessions: { some: { userId, status: 'COMPLETED' } } } }),
      this.prisma.task.count({ where: { archived: false } }),
    ]);
    const results = evaluations.map((evaluation) => ({
      sessionId: evaluation.sessionId,
      overallScore: evaluation.overallScore,
      createdAt: evaluation.createdAt,
      criteria: evaluation.criterionScores.map((score) => ({
        key: score.criterionKey,
        name: score.criterionName,
        score: score.score,
      })),
    }));
    return calculateProgress(results, { solvedTasks, activeTasks });
  }
}
