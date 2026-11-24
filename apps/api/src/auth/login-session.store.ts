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
 * Login sessions live only in Redis, under `login-session:<id>`.
 * Redis removes a key after 7 days without a request. The stored
 * `expiresAt` makes the same rule testable with a fake clock.
 */
@Injectable()
export class LoginSessionStore {
  constructor(
    @Inject(REDIS) private readonly redis: Redis,
    private readonly clock: Clock,
  ) {}

  async create(userId: string): Promise<string> {
    const id = randomBytes(32).toString('base64url');
    await this.redis.set(loginSessionKey(id), this.value(userId), 'EX', LOGIN_SESSION_TTL_SECONDS);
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
    // XX: never bring back a login session that a parallel logout deleted.
    const extended = await this.redis.set(
      loginSessionKey(id),
      this.value(stored.userId),
      'EX',
      LOGIN_SESSION_TTL_SECONDS,
      'XX',
    );
    return extended ? stored.userId : undefined;
  }

  async exists(id: string): Promise<boolean> {
    return (await this.redis.exists(loginSessionKey(id))) === 1;
  }

  async delete(id: string): Promise<void> {
    await this.redis.del(loginSessionKey(id));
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
