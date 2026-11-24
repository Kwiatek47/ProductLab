import { Inject, Injectable } from '@nestjs/common';
import { Redis } from 'ioredis';
import { randomBytes } from 'node:crypto';
import { Clock } from '../common/clock';
import { REDIS } from '../redis/redis.module';

/** Spec 001/R10: 5 login attempts per minute per IP address. */
export const LOGIN_ATTEMPT_LIMIT = 5;
export const LOGIN_ATTEMPT_WINDOW_MS = 60_000;

/**
 * Sliding window in one sorted set per IP. Scores are attempt times from the
 * injected clock. The script runs atomically, so parallel requests cannot
 * pass the limit together. A refused attempt is not stored.
 * KEYS[1] key, ARGV: now, window, limit, unique member.
 */
const attemptScript = `
local now = tonumber(ARGV[1])
local window = tonumber(ARGV[2])
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', now - window)
if redis.call('ZCARD', KEYS[1]) >= tonumber(ARGV[3]) then
  return 0
end
redis.call('ZADD', KEYS[1], now, ARGV[4])
redis.call('PEXPIRE', KEYS[1], window)
return 1
`;

/** Counts login attempts per client IP in Redis, under `login-attempts:<ip>`. */
@Injectable()
export class LoginRateLimitStore {
  constructor(
    @Inject(REDIS) private readonly redis: Redis,
    private readonly clock: Clock,
  ) {}

  /** Records an attempt. Returns false when the IP already used its 5 attempts in the last minute. */
  async tryAttempt(ip: string): Promise<boolean> {
    const now = this.clock.now();
    const member = `${now}-${randomBytes(8).toString('hex')}`;
    const allowed = await this.redis.eval(
      attemptScript,
      1,
      loginAttemptsKey(ip),
      now,
      LOGIN_ATTEMPT_WINDOW_MS,
      LOGIN_ATTEMPT_LIMIT,
      member,
    );
    return allowed === 1;
  }
}

/** Redis key of the login attempts of one client IP. */
export function loginAttemptsKey(ip: string): string {
  return `login-attempts:${ip}`;
}
