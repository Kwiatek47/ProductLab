import { Inject, Injectable } from '@nestjs/common';
import { Redis } from 'ioredis';
import { REDIS } from '../redis/redis.module';

/**
 * Live state of a running session (architecture.md, "Redis").
 * Times are milliseconds since the Unix epoch, so a restart does not reset a clock.
 * T06 adds the board, T07 rebuilds timers from these timestamps.
 */
export interface LiveSessionState {
  sessionId: string;
  currentPhaseId: string;
  currentPhaseOrder: number;
  phaseEndsAt: number;
  deadlineAt: number;
}

/** Where live session state lives. The core implementation is Redis (architecture.md, "Scaling path"). */
export abstract class SessionStateStore {
  abstract save(state: LiveSessionState): Promise<void>;
  abstract get(sessionId: string): Promise<LiveSessionState | undefined>;
  abstract delete(sessionId: string): Promise<void>;
  /**
   * The speaker switch (spec 006/R8), stored apart from the rest of the state,
   * so a switch never overwrites a parallel state change. Undefined: never set.
   */
  abstract getVoiceOutput(sessionId: string): Promise<boolean | undefined>;
  abstract saveVoiceOutput(sessionId: string, enabled: boolean): Promise<void>;
}

/** Only a cleanup limit: no session lasts this long. */
const ttlSeconds = 2 * 24 * 60 * 60;

@Injectable()
export class RedisSessionStateStore extends SessionStateStore {
  constructor(@Inject(REDIS) private readonly redis: Redis) {
    super();
  }

  async save(state: LiveSessionState): Promise<void> {
    await this.redis.set(liveSessionKey(state.sessionId), JSON.stringify(state), 'EX', ttlSeconds);
  }

  async get(sessionId: string): Promise<LiveSessionState | undefined> {
    const raw = await this.redis.get(liveSessionKey(sessionId));
    return raw ? (JSON.parse(raw) as LiveSessionState) : undefined;
  }

  async delete(sessionId: string): Promise<void> {
    await this.redis.del(liveSessionKey(sessionId), voiceOutputKey(sessionId));
  }

  async getVoiceOutput(sessionId: string): Promise<boolean | undefined> {
    const raw = await this.redis.get(voiceOutputKey(sessionId));
    return raw === null ? undefined : raw === 'on';
  }

  async saveVoiceOutput(sessionId: string, enabled: boolean): Promise<void> {
    await this.redis.set(voiceOutputKey(sessionId), enabled ? 'on' : 'off', 'EX', ttlSeconds);
  }
}

/** Redis key of the speaker switch of a session (spec 006/R8). */
export function voiceOutputKey(sessionId: string): string {
  return `${liveSessionKey(sessionId)}:voice-output`;
}

/** Redis key of the live state of a session. */
export function liveSessionKey(sessionId: string): string {
  return `live-session:${sessionId}`;
}
