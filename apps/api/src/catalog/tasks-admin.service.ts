import { Injectable, Logger, NotFoundException, OnApplicationBootstrap } from '@nestjs/common';
import { Cache } from '../cache/cache';
import { adminTasksCacheKey, CacheGroup } from '../cache/cache-keys';
import { Level, Prisma, Task } from '../generated/prisma/client';
import type { Page } from '../common/pagination';
import { PrismaService } from '../prisma/prisma.service';
import { CreateTaskDto, ListTasksQuery, UpdateTaskDto } from './tasks-admin.dto';

const DEFAULT_LIMIT = 20;

/** One task as the admin sees it: with hidden notes, archived flag and usage (spec 002, "Contracts"). */
export interface AdminTaskView {
  id: string;
  number: number;
  title: string;
  text: string;
  modes: string[];
  level: Level;
  expectedTopics: string[];
  plannedRequirements: string[];
  archived: boolean;
  createdAt: string;
  updatedAt: string;
  sessionCount: number;
  /** Average overall score of the task's results (all users), rounded. Null without a result. */
  averageScore: number | null;
}

/**
 * Admin operations on the task catalog (spec 002/R3, R6, R7).
 * The list is cached per query (spec 002/R9). A task change deletes every task list
 * entry and the progress entries, which count the active tasks.
 */
@Injectable()
export class TasksAdminService implements OnApplicationBootstrap {
  private readonly logger = new Logger(TasksAdminService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: Cache,
  ) {}

  /** The seed runs before the api starts and may add or change tasks, so the start deletes the task lists too. */
  async onApplicationBootstrap(): Promise<void> {
    await this.afterTaskChange();
  }

  list(query: ListTasksQuery): Promise<Page<AdminTaskView>> {
    const page = Number(query.page ?? 1);
    const limit = Number(query.limit ?? DEFAULT_LIMIT);
    const key = adminTasksCacheKey({
      mode: query.mode,
      level: query.level,
      archived: query.archived,
      search: query.search || undefined,
      page,
      limit,
    });
    return this.cache.remember(key, () => this.load(query, page, limit), CacheGroup.adminTasks);
  }

  private async load(query: ListTasksQuery, page: number, limit: number): Promise<Page<AdminTaskView>> {
    const where: Prisma.TaskWhereInput = {
      ...(query.mode ? { modes: { has: query.mode } } : {}),
      ...(query.level ? { level: query.level } : {}),
      ...(query.archived ? { archived: query.archived === 'true' } : {}),
      ...(query.search ? { title: { contains: query.search, mode: 'insensitive' } } : {}),
    };
    const [tasks, total] = await this.prisma.$transaction([
      this.prisma.task.findMany({
        where,
        orderBy: { number: 'asc' },
        skip: (page - 1) * limit,
        take: limit,
        include: { _count: { select: { sessions: true } } },
      }),
      this.prisma.task.count({ where }),
    ]);
    const averages = await this.averageScores(tasks.map((task) => task.id));
    return {
      items: tasks.map((task) => toAdminTaskView(task, task._count.sessions, averages.get(task.id) ?? null)),
      total,
      page,
      limit,
    };
  }

  async create(dto: CreateTaskDto): Promise<AdminTaskView> {
    const { title, text, modes, level, expectedTopics, plannedRequirements } = dto;
    const task = await this.prisma.task.create({
      data: { title, text, modes, level, expectedTopics, plannedRequirements },
    });
    await this.afterTaskChange();
    return toAdminTaskView(task, 0, null);
  }

  /** Changes the given fields. `archived: false` restores the task (spec 002/R7). Throws 404 for an unknown id. */
  async update(id: string, dto: UpdateTaskDto): Promise<AdminTaskView> {
    const { title, text, modes, level, expectedTopics, plannedRequirements, archived } = dto;
    const task = await this.prisma.task
      .update({
        where: { id },
        data: { title, text, modes, level, expectedTopics, plannedRequirements, archived },
        include: { _count: { select: { sessions: true } } },
      })
      .catch(rethrowNotFound);
    await this.afterTaskChange();
    const averages = await this.averageScores([task.id]);
    return toAdminTaskView(task, task._count.sessions, averages.get(task.id) ?? null);
  }

  /** Archives the task; it is never deleted, so old sessions keep it (spec 002/R7). Throws 404 for an unknown id. */
  async archive(id: string): Promise<void> {
    await this.prisma.task.update({ where: { id }, data: { archived: true } }).catch(rethrowNotFound);
    await this.afterTaskChange();
  }

  /**
   * A task change touches the task lists of every user and the admin, and the active task
   * count in every user's progress (architecture.md, "Redis"). The change is stored already,
   * so a cache error must not answer 500; the entries expire within 10 minutes anyway.
   */
  private async afterTaskChange(): Promise<void> {
    await this.cache.deleteGroup(CacheGroup.adminTasks, CacheGroup.availableTasks, CacheGroup.progress).catch((error: unknown) => {
      this.logger.error(`Task list cache not deleted: ${error instanceof Error ? error.message : String(error)}`);
    });
  }

  /** The average overall score of all results per task, rounded to an integer (spec 002, "Contracts"). */
  private async averageScores(taskIds: string[]): Promise<Map<string, number>> {
    const results = await this.prisma.evaluation.findMany({
      where: { session: { taskId: { in: taskIds } } },
      select: { overallScore: true, session: { select: { taskId: true } } },
    });
    const scoresByTask = new Map<string, number[]>();
    for (const { overallScore, session } of results) {
      scoresByTask.set(session.taskId, [...(scoresByTask.get(session.taskId) ?? []), overallScore]);
    }
    return new Map(
      [...scoresByTask].map(([taskId, scores]) => [taskId, Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length)]),
    );
  }
}

/** Prisma P2025: the record to change does not exist. */
function rethrowNotFound(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
    throw new NotFoundException('Task not found');
  }
  throw error;
}

function toAdminTaskView(task: Task, sessionCount: number, averageScore: number | null): AdminTaskView {
  return {
    id: task.id,
    number: task.number,
    title: task.title,
    text: task.text,
    modes: task.modes,
    level: task.level,
    expectedTopics: task.expectedTopics,
    plannedRequirements: task.plannedRequirements,
    archived: task.archived,
    createdAt: task.createdAt.toISOString(),
    updatedAt: task.updatedAt.toISOString(),
    sessionCount,
    averageScore,
  };
}
