import { Inject, Injectable } from '@nestjs/common';
import { Redis } from 'ioredis';
import { REDIS } from '../redis/redis.module';
import { Board } from './board';

/** A board with its version, as stored in Redis. */
export interface VersionedBoard {
  version: number;
  board: Board;
}

export type BoardWriteResult =
  | { status: 'ok'; previous: VersionedBoard }
  | { status: 'stale'; currentVersion: number }
  /** Redis has no board of this phase: load it from PostgreSQL first. */
  | { status: 'missing' };

/** Only a cleanup limit, as for the rest of the live state: no session lasts this long. */
const ttlSeconds = 2 * 24 * 60 * 60;

/**
 * Accepts the board only when its version is the stored version plus one
 * (spec 004/R4). One step in Redis, so two tabs cannot both win.
 */
const writeScript = `
local current = redis.call('HGET', KEYS[1], ARGV[1])
if not current then return {'missing'} end
local version = cjson.decode(current).version
if tonumber(ARGV[2]) ~= version + 1 then return {'stale', tostring(version)} end
redis.call('HSET', KEYS[1], ARGV[1], ARGV[3])
redis.call('EXPIRE', KEYS[1], ARGV[4])
return {'ok', current}
`;

/**
 * Live boards of a session in Redis (spec 004 "Contracts", architecture.md
 * "Redis"): one hash per session, `live-board:<sessionId>`, one field per
 * phase id with `{ version, board }`. A separate key from `live-session:<id>`,
 * so board writes and the rest of the live state never overwrite each other.
 */
@Injectable()
export class LiveBoardStore {
  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  async write(sessionId: string, phaseId: string, next: VersionedBoard): Promise<BoardWriteResult> {
    const result = (await this.redis.eval(
      writeScript,
      1,
      liveBoardKey(sessionId),
      phaseId,
      String(next.version),
      JSON.stringify(next),
      String(ttlSeconds),
    )) as [string, string?];
    const [status, value = ''] = result;
    if (status === 'missing') return { status: 'missing' };
    if (status === 'stale') return { status: 'stale', currentVersion: Number(value) };
    return { status: 'ok', previous: JSON.parse(value) as VersionedBoard };
  }

  /** Stores the board loaded from PostgreSQL, unless Redis already has one for the phase. */
  async seed(sessionId: string, phaseId: string, board: VersionedBoard): Promise<void> {
    const key = liveBoardKey(sessionId);
    await this.redis.multi().hsetnx(key, phaseId, JSON.stringify(board)).expire(key, ttlSeconds).exec();
  }

  async delete(sessionId: string): Promise<void> {
    await this.redis.del(liveBoardKey(sessionId));
  }

  /** All live boards of a session, by phase id. Empty when Redis lost them. */
  async getAll(sessionId: string): Promise<Map<string, VersionedBoard>> {
    const fields = await this.redis.hgetall(liveBoardKey(sessionId));
    return new Map(Object.entries(fields).map(([phaseId, raw]) => [phaseId, JSON.parse(raw) as VersionedBoard]));
  }
}

/** Redis key of the live boards of a session. */
export function liveBoardKey(sessionId: string): string {
  return `live-board:${sessionId}`;
}
