import { Inject, Injectable } from '@nestjs/common';
import { Redis } from 'ioredis';
import { randomBytes } from 'node:crypto';
import { Clock } from '../common/clock';
import { REDIS } from '../redis/redis.module';
import { LOGIN_SESSION_TTL_SECONDS } from './login-cookie';

interface StoredLoginSession {
  userId: string;
  /** Milliseconds since the Unix epoch, from the injected clock. */
  expiresAt: number;
}

const ttlMilliseconds = LOGIN_SESSION_TTL_SECONDS * 1000;

/**
 * Stores a new login session and adds it to the user's index. Ids of login
 * sessions that Redis already removed by their TTL leave the index.
 * KEYS[1] login session, KEYS[2] index. ARGV: value, ttl seconds, id, key prefix.
 */
const createScript = `
for _, id in ipairs(redis.call('SMEMBERS', KEYS[2])) do
  if redis.call('EXISTS', ARGV[4] .. id) == 0 then
    redis.call('SREM', KEYS[2], id)
  end
end
redis.call('SET', KEYS[1], ARGV[1], 'EX', ARGV[2])
redis.call('SADD', KEYS[2], ARGV[3])
redis.call('EXPIRE', KEYS[2], ARGV[2])
return 1
`;

/**
 * Extends a login session that still exists (XX: never bring back one that a
 * parallel logout deleted) and keeps it in the user's index, also when it was
 * created before the index existed.
 * KEYS[1] login session, KEYS[2] index. ARGV: value, ttl seconds, id.
 */
const touchScript = `
if not redis.call('SET', KEYS[1], ARGV[1], 'EX', ARGV[2], 'XX') then
  return 0
end
redis.call('SADD', KEYS[2], ARGV[3])
redis.call('EXPIRE', KEYS[2], ARGV[2])
return 1
`;

/**
 * Login sessions live only in Redis, under `login-session:<id>`.
 * Redis removes a key after 7 days without a request. The stored
 * `expiresAt` makes the same rule testable with a fake clock.
 *
 * The set `user-login-sessions:<userId>` lists the login session ids of a
 * user, so account delete can end all of them (spec 001/R9). It lives as
 * long as the newest login session of the user.
 */
@Injectable()
export class LoginSessionStore {
  constructor(
    @Inject(REDIS) private readonly redis: Redis,
    private readonly clock: Clock,
  ) {}

  async create(userId: string): Promise<string> {
    const id = randomBytes(32).toString('base64url');
    await this.redis.eval(
      createScript,
      2,
      loginSessionKey(id),
      userLoginSessionsKey(userId),
      this.value(userId),
      LOGIN_SESSION_TTL_SECONDS,
      id,
      loginSessionKey(''),
    );
    return id;
  }

  /**
   * Returns the user id of a valid login session and extends its lifetime
   * to 7 days again. Returns undefined for a missing or expired session.
   */
  async touch(id: string): Promise<string | undefined> {
    const raw = await this.redis.get(loginSessionKey(id));
    if (!raw) return undefined;
    const stored = JSON.parse(raw) as StoredLoginSession;
    if (stored.expiresAt <= this.clock.now()) {
      await this.delete(id);
      return undefined;
    }
    const extended = await this.redis.eval(
      touchScript,
      2,
      loginSessionKey(id),
      userLoginSessionsKey(stored.userId),
      this.value(stored.userId),
      LOGIN_SESSION_TTL_SECONDS,
      id,
    );
    return extended === 1 ? stored.userId : undefined;
  }

  async exists(id: string): Promise<boolean> {
    return (await this.redis.exists(loginSessionKey(id))) === 1;
  }

  async delete(id: string): Promise<void> {
    const raw = await this.redis.get(loginSessionKey(id));
    const multi = this.redis.multi().del(loginSessionKey(id));
    if (raw) multi.srem(userLoginSessionsKey((JSON.parse(raw) as StoredLoginSession).userId), id);
    await multi.exec();
  }

  /** Deletes every login session of the user and the index. Returns the deleted ids. */
  async deleteAllOfUser(userId: string): Promise<string[]> {
    const ids = await this.redis.smembers(userLoginSessionsKey(userId));
    await this.redis.del(userLoginSessionsKey(userId), ...ids.map(loginSessionKey));
    return ids;
  }

  private value(userId: string): string {
    const stored: StoredLoginSession = { userId, expiresAt: this.clock.now() + ttlMilliseconds };
    return JSON.stringify(stored);
  }
}

/** Redis key of a login session. */
export function loginSessionKey(id: string): string {
  return `login-session:${id}`;
}

/** Redis key of the set of login session ids of a user. */
export function userLoginSessionsKey(userId: string): string {
  return `user-login-sessions:${userId}`;
}
