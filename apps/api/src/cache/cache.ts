import { Inject, Injectable, Logger } from '@nestjs/common';
import { Redis } from 'ioredis';
import { REDIS } from '../redis/redis.module';

/** Every cache entry expires after 10 minutes (architecture.md, "Redis"). */
export const CACHE_TTL_SECONDS = 10 * 60;

/**
 * Cache of read results (architecture.md, "Scaling path"). Values are JSON.
 * The code that changes the data deletes the entry; the expiry is the safety net.
 */
export abstract class Cache {
  /**
   * The stored value. Without one, loads the value and stores it, unless
   * `delete` ran for the key while it loaded: then the loaded value may be
   * old, so it is returned but not stored.
   */
  abstract remember<T>(key: string, load: () => Promise<T>): Promise<T>;

  /** Deletes the entries after their data changed. A load that started before is not stored. */
  abstract delete(...keys: string[]): Promise<void>;

  /** Deletes the entries and everything the cache keeps about them, for the account delete (spec 001/R9). */
  abstract forget(...keys: string[]): Promise<void>;
}

/** The key that counts the deletes of an entry, so a slow load does not store an old value. */
export function cacheVersionKey(key: string): string {
  return `${key}:version`;
}

/** Stores the value only when the version is still the one read before the load (KEYS: entry, version). */
const SET_IF_VERSION = `
local current = redis.call('GET', KEYS[2])
if current == false then current = '' end
if current == ARGV[1] then
  redis.call('SET', KEYS[1], ARGV[2], 'EX', ARGV[3])
end
return 0`;

@Injectable()
export class RedisCache extends Cache {
  private readonly logger = new Logger(RedisCache.name);

  constructor(@Inject(REDIS) private readonly redis: Redis) {
    super();
  }

  /** Redis errors are logged and the value comes from `load`: the cache never makes a read fail. */
  async remember<T>(key: string, load: () => Promise<T>): Promise<T> {
    let version: string;
    try {
      const [cached, stored] = await this.redis.mget(key, cacheVersionKey(key));
      if (typeof cached === 'string') return JSON.parse(cached) as T;
      version = stored ?? '';
    } catch (error) {
      this.logger.warn(`Cache read of ${key} failed: ${messageOf(error)}`);
      return load();
    }
    const value = await load();
    await this.redis
      .eval(SET_IF_VERSION, 2, key, cacheVersionKey(key), version, JSON.stringify(value), CACHE_TTL_SECONDS)
      .catch((error: unknown) => this.logger.warn(`Cache write of ${key} failed: ${messageOf(error)}`));
    return value;
  }

  async delete(...keys: string[]): Promise<void> {
    if (keys.length === 0) return;
    const batch = this.redis.multi().del(...keys);
    for (const key of keys) {
      batch.incr(cacheVersionKey(key)).expire(cacheVersionKey(key), CACHE_TTL_SECONDS);
    }
    await batch.exec();
  }

  async forget(...keys: string[]): Promise<void> {
    if (keys.length > 0) await this.redis.del(...keys, ...keys.map(cacheVersionKey));
  }
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
