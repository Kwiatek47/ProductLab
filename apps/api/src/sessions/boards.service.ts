import { BadRequestException, Injectable, Logger, NotFoundException, OnModuleDestroy } from '@nestjs/common';
import { findPhase } from '../catalog/definitions';
import { TimerHandle, Timers } from '../common/timers';
import type { Prisma, SessionPhase } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { Board, boardProblems, sameContent } from './board';
import { LiveBoardStore, VersionedBoard } from './live-board.store';

/** The board saves from Redis to PostgreSQL this long after the first unsaved change (spec 004/R6). */
export const BOARD_SAVE_DELAY_MS = 30_000;

/** `board:update` with a version that is not the next one (spec 004/R4). */
export class StaleBoardVersionError extends Error {
  constructor(readonly currentVersion: number) {
    super(`Board version is not the next one. Current version: ${currentVersion}`);
  }
}

export interface AcceptedBoard {
  version: number;
  /** False when only positions changed: moving is not a change (spec 005/R5). */
  contentChanged: boolean;
}

/**
 * Boards of session phases (spec 004): live in Redis, saved to PostgreSQL
 * every 30 seconds while they change, loaded from PostgreSQL when Redis lost
 * them. Only the owner's `board:update` writes a board (spec 004/R9).
 * SessionsService checks the owner, the status and the current phase first.
 */
@Injectable()
export class BoardsService implements OnModuleDestroy {
  private readonly logger = new Logger(BoardsService.name);
  private readonly pendingSaves = new Map<string, TimerHandle>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly store: LiveBoardStore,
    private readonly timers: Timers,
  ) {}

  /** The board of each phase: from Redis, or from PostgreSQL when Redis has none (spec 004/R7). */
  async boardsOf(sessionId: string, phases: SessionPhase[]): Promise<Map<string, VersionedBoard>> {
    const live = await this.store.getAll(sessionId);
    return new Map(phases.map((phase) => [phase.id, live.get(phase.id) ?? storedBoard(phase)]));
  }

  /**
   * Validates the board against the phase palette (spec 004/R5), then stores
   * it in Redis when its version is the next one (spec 004/R4).
   * Throws 400 for an invalid board and StaleBoardVersionError for a wrong version.
   */
  async accept(sessionId: string, phase: SessionPhase, version: number, board: Board): Promise<AcceptedBoard> {
    const definition = findPhase(phase.phaseKey);
    if (!definition) throw new Error(`Unknown phase ${phase.phaseKey}`);
    const problems = boardProblems(board, definition.palette);
    if (problems.length > 0) throw new BadRequestException(problems.join('; '));

    let result = await this.store.write(sessionId, phase.id, { version, board });
    if (result.status === 'missing') {
      // The live state is gone, for example after a Redis restart: PostgreSQL first (architecture.md, "Session resume").
      await this.store.seed(sessionId, phase.id, storedBoard(phase));
      result = await this.store.write(sessionId, phase.id, { version, board });
      // An account delete may have removed the session after it was read (spec 001/R9): never leave its board behind.
      if (!(await this.prisma.session.findUnique({ where: { id: sessionId }, select: { id: true } }))) {
        await this.forget(sessionId);
        throw new NotFoundException('Session not found');
      }
    }
    if (result.status === 'stale') throw new StaleBoardVersionError(result.currentVersion);
    if (result.status === 'missing') throw new Error(`Board of phase ${phase.id} is missing in Redis`);

    this.scheduleSave(sessionId);
    return { version, contentChanged: !sameContent(result.previous.board, board) };
  }

  /**
   * Saves the live boards of the session to PostgreSQL now. A newer version
   * in PostgreSQL is never replaced. T07 and T14 call it at session end and
   * on phase change (spec 004/R6).
   */
  async saveBoards(sessionId: string): Promise<void> {
    this.pendingSaves.get(sessionId)?.cancel();
    this.pendingSaves.delete(sessionId);
    const live = await this.store.getAll(sessionId);
    for (const [phaseId, { version, board }] of live) {
      await this.prisma.sessionPhase.updateMany({
        where: { id: phaseId, sessionId, boardVersion: { lt: version } },
        data: { board: board as unknown as Prisma.InputJsonValue, boardVersion: version },
      });
    }
  }

  /**
   * Drops the live boards and the pending save of a session that no longer
   * exists, for example after an account delete (spec 001/R9).
   */
  async forget(sessionId: string): Promise<void> {
    this.pendingSaves.get(sessionId)?.cancel();
    this.pendingSaves.delete(sessionId);
    await this.store.delete(sessionId);
  }

  onModuleDestroy(): void {
    this.pendingSaves.forEach((timer) => timer.cancel());
    this.pendingSaves.clear();
  }

  /** One save 30 seconds after the first unsaved change, so at most 30 seconds are lost (NFR5). */
  private scheduleSave(sessionId: string): void {
    if (this.pendingSaves.has(sessionId)) return;
    const timer = this.timers.schedule(BOARD_SAVE_DELAY_MS, () =>
      this.saveBoards(sessionId).catch((error: unknown) =>
        this.logger.error(`Board save of session ${sessionId} failed: ${error instanceof Error ? error.stack : String(error)}`),
      ),
    );
    this.pendingSaves.set(sessionId, timer);
  }
}

function storedBoard(phase: SessionPhase): VersionedBoard {
  return { version: phase.boardVersion, board: phase.board as unknown as Board };
}
