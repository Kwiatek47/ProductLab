import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Random } from '../common/random';
import { Level, Prisma, Task } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { choosePlannedRequirements } from './planned-requirements';

/** Tasks from the database (spec 002). Modes and phases come from definitions.ts. */
@Injectable()
export class CatalogService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly random: Random,
  ) {}

  /**
   * A random active task for the mode and level (spec 003/R3).
   * Tasks the user has never COMPLETED come first. Returns null when no task matches.
   * Pass `db` to read inside the caller's transaction.
   */
  async drawTask(
    userId: string,
    mode: string,
    level: Level,
    db: Prisma.TransactionClient = this.prisma,
  ): Promise<Task | null> {
    const candidates = await db.task.findMany({
      where: { archived: false, level, modes: { has: mode } },
      orderBy: { number: 'asc' },
    });
    if (candidates.length === 0) return null;
    const solved = await db.session.findMany({
      where: { userId, status: 'COMPLETED', taskId: { in: candidates.map((task) => task.id) } },
      select: { taskId: true },
      distinct: ['taskId'],
    });
    return chooseTask(candidates, new Set(solved.map((session) => session.taskId)), this.random);
  }

  /** 1 or 2 of the task's planned requirements, picked at random for a new session (spec 003/R4). */
  plannedRequirementsFor(task: Pick<Task, 'plannedRequirements'>): string[] {
    return choosePlannedRequirements(task.plannedRequirements, this.random);
  }

  /**
   * The task a user picked from the list (spec 003/R2). 404 when it is
   * unknown or archived, 400 when it does not support the mode.
   * Pass `db` to read inside the caller's transaction.
   */
  async chosenTask(taskId: string, mode: string, db: Prisma.TransactionClient = this.prisma): Promise<Task> {
    const task = await db.task.findFirst({ where: { id: taskId, archived: false } });
    if (!task) throw new NotFoundException('Task not found');
    if (!task.modes.includes(mode)) throw new BadRequestException('The task does not support this mode');
    return task;
  }
}

/** Picks from the unsolved tasks, or from all of them when every task is solved. */
export function chooseTask<T extends { id: string }>(
  candidates: readonly T[],
  solvedIds: ReadonlySet<string>,
  random: Random,
): T {
  const unsolved = candidates.filter((task) => !solvedIds.has(task.id));
  return random.pick(unsolved.length > 0 ? unsolved : candidates);
}
