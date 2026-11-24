import { Injectable, NotFoundException } from '@nestjs/common';
import { Level, Prisma, Task } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateTaskDto, ListTasksQuery, UpdateTaskDto } from './tasks-admin.dto';

/** A page of a list (docs/api.md, "Common rules"). */
export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
}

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
  /** Average overall score of the task's sessions. Null until results exist (evaluation comes with T12). */
  averageScore: number | null;
}

/** Admin operations on the task catalog (spec 002/R3, R6, R7). */
@Injectable()
export class TasksAdminService {
  constructor(private readonly prisma: PrismaService) {}

  async list(query: ListTasksQuery): Promise<Page<AdminTaskView>> {
    const page = Number(query.page ?? 1);
    const limit = Number(query.limit ?? DEFAULT_LIMIT);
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
    return { items: tasks.map((task) => toAdminTaskView(task, task._count.sessions)), total, page, limit };
  }

  async create(dto: CreateTaskDto): Promise<AdminTaskView> {
    const { title, text, modes, level, expectedTopics, plannedRequirements } = dto;
    const task = await this.prisma.task.create({
      data: { title, text, modes, level, expectedTopics, plannedRequirements },
    });
    return toAdminTaskView(task, 0);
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
    return toAdminTaskView(task, task._count.sessions);
  }

  /** Archives the task; it is never deleted, so old sessions keep it (spec 002/R7). Throws 404 for an unknown id. */
  async archive(id: string): Promise<void> {
    await this.prisma.task.update({ where: { id }, data: { archived: true } }).catch(rethrowNotFound);
  }
}

/** Prisma P2025: the record to change does not exist. */
function rethrowNotFound(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
    throw new NotFoundException('Task not found');
  }
  throw error;
}

function toAdminTaskView(task: Task, sessionCount: number): AdminTaskView {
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
    averageScore: null,
  };
}
