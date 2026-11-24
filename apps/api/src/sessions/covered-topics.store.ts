import { Inject, Injectable } from '@nestjs/common';
import { Redis } from 'ioredis';
import { REDIS } from '../redis/redis.module';

/**
 * Expected topics covered so far in a live session (spec 005/R6), part of the
 * live state in Redis. Only a hint for the interviewer: when Redis loses it,
 * the plan starts again from no covered topics, and the conversation still
 * holds what was said.
 */
export abstract class CoveredTopicsStore {
  abstract add(sessionId: string, topics: readonly string[]): Promise<void>;
  abstract get(sessionId: string): Promise<string[]>;
  /** Called when the session ends or is deleted. */
  abstract delete(sessionId: string): Promise<void>;
}

/** Only a cleanup limit, like the live session state: no session lasts this long. */
const ttlSeconds = 2 * 24 * 60 * 60;

@Injectable()
export class RedisCoveredTopicsStore extends CoveredTopicsStore {
  constructor(@Inject(REDIS) private readonly redis: Redis) {
    super();
  }

  async add(sessionId: string, topics: readonly string[]): Promise<void> {
    if (topics.length === 0) return;
    const key = coveredTopicsKey(sessionId);
    await this.redis.multi().sadd(key, ...topics).expire(key, ttlSeconds).exec();
  }

  async get(sessionId: string): Promise<string[]> {
    return (await this.redis.smembers(coveredTopicsKey(sessionId))).sort();
  }

  async delete(sessionId: string): Promise<void> {
    await this.redis.del(coveredTopicsKey(sessionId));
  }
}

/** Redis key of the covered topics of a session: a set. */
export function coveredTopicsKey(sessionId: string): string {
  return `live-session-topics:${sessionId}`;
}
