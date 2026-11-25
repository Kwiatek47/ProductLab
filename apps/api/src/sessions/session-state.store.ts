import { Inject, Injectable } from '@nestjs/common';
import { Redis } from 'ioredis';
import { REDIS } from '../redis/redis.module';

/**
 * Live state of a running session (architecture.md, "Redis").
 * Times are milliseconds since the Unix epoch, so a restart does not reset a clock.
 * The boards, the speaker switch and the phase proposal have their own keys.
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
  /**
   * Stores the id of the proposed next phase (spec 005/R13), only when no
   * proposal waits. Returns true when it was stored.
   */
  abstract proposePhase(sessionId: string, nextPhaseId: string): Promise<boolean>;
  /** The id of the proposed next phase, undefined when no proposal waits. */
  abstract pendingPhase(sessionId: string): Promise<string | undefined>;
  /** Removes the waiting proposal and returns its phase id, so only one answer can take it (spec 005/R14). */
  abstract takePendingPhase(sessionId: string): Promise<string | undefined>;
  /** No proposal before this time (ms since the Unix epoch), for example after a decline. Undefined clears it. */
  abstract saveNextProposalAt(sessionId: string, at: number | undefined): Promise<void>;
  /** 0 when no pause is set. */
  abstract nextProposalAt(sessionId: string): Promise<number>;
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
    await this.redis.del(
      liveSessionKey(sessionId),
      voiceOutputKey(sessionId),
      phaseProposalKey(sessionId),
      nextProposalAtKey(sessionId),
    );
  }

  async proposePhase(sessionId: string, nextPhaseId: string): Promise<boolean> {
    return (await this.redis.set(phaseProposalKey(sessionId), nextPhaseId, 'EX', ttlSeconds, 'NX')) === 'OK';
  }

  async pendingPhase(sessionId: string): Promise<string | undefined> {
    return (await this.redis.get(phaseProposalKey(sessionId))) ?? undefined;
  }

  async takePendingPhase(sessionId: string): Promise<string | undefined> {
    return (await this.redis.getdel(phaseProposalKey(sessionId))) ?? undefined;
  }

  async saveNextProposalAt(sessionId: string, at: number | undefined): Promise<void> {
    if (at === undefined) await this.redis.del(nextProposalAtKey(sessionId));
    else await this.redis.set(nextProposalAtKey(sessionId), String(at), 'EX', ttlSeconds);
  }

  async nextProposalAt(sessionId: string): Promise<number> {
    return Number((await this.redis.get(nextProposalAtKey(sessionId))) ?? 0);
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

/** Redis key of the waiting phase proposal of a session (spec 005/R13). */
export function phaseProposalKey(sessionId: string): string {
  return `${liveSessionKey(sessionId)}:phase-proposal`;
}

/** Redis key of the earliest time of the next phase proposal (spec 005/R14). */
export function nextProposalAtKey(sessionId: string): string {
  return `${liveSessionKey(sessionId)}:next-proposal-at`;
}

/** Redis key of the live state of a session. */
export function liveSessionKey(sessionId: string): string {
  return `live-session:${sessionId}`;
}
