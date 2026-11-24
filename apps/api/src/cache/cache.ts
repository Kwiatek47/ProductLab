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
   * `delete` ran for the key, or `deleteGroup` for its group, while it loaded:
   * then the loaded value may be old, so it is returned but not stored.
   * A key in a group starts with `<group>:`.
   */
  abstract remember<T>(key: string, load: () => Promise<T>, group?: string): Promise<T>;

  /** Deletes the entries after their data changed. A load that started before is not stored. */
  abstract delete(...keys: string[]): Promise<void>;

  /**
   * Deletes every entry of the groups, for a change that touches many entries
   * (for example a task change and the task lists of all users). A load in the group
   * that started before is not stored.
   */
  abstract deleteGroup(...groups: string[]): Promise<void>;

  /** Deletes the entries and everything the cache keeps about them, for the account delete (spec 001/R9). */
  abstract forget(...keys: string[]): Promise<void>;
}

/** The key that counts the deletes of an entry, so a slow load does not store an old value. */
export function cacheVersionKey(key: string): string {
  return `${key}:version`;
}

/**
 * Stores the value only when every version is still the one read before the load.
 * KEYS: entry, then the version keys. ARGV: the versions read, then the value and the expiry.
 */
const SET_IF_VERSIONS = `
for i = 2, #KEYS do
  local current = redis.call('GET', KEYS[i])
  if current == false then current = '' end
  if current ~= ARGV[i - 1] then return 0 end
end
redis.call('SET', KEYS[1], ARGV[#KEYS], 'EX', ARGV[#KEYS + 1])
return 1`;

@Injectable()
export class RedisCache extends Cache {
  private readonly logger = new Logger(RedisCache.name);

  constructor(@Inject(REDIS) private readonly redis: Redis) {
    super();
  }

  /** Redis errors are logged and the value comes from `load`: the cache never makes a read fail. */
  async remember<T>(key: string, load: () => Promise<T>, group?: string): Promise<T> {
    const versionKeys = group === undefined ? [cacheVersionKey(key)] : [cacheVersionKey(key), cacheVersionKey(group)];
    let versions: string[];
    try {
      const [cached, ...stored] = await this.redis.mget(key, ...versionKeys);
      if (typeof cached === 'string') return JSON.parse(cached) as T;
      versions = stored.map((version) => version ?? '');
    } catch (error) {
      this.logger.warn(`Cache read of ${key} failed: ${messageOf(error)}`);
      return load();
    }
    const value = await load();
    await this.redis
      .eval(SET_IF_VERSIONS, 1 + versionKeys.length, key, ...versionKeys, ...versions, JSON.stringify(value), CACHE_TTL_SECONDS)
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

  /**
   * Counts up the group versions first, so a running load does not store its value,
   * then deletes the keys of each group with SCAN (never KEYS, which blocks Redis).
   */
  async deleteGroup(...groups: string[]): Promise<void> {
    if (groups.length === 0) return;
    const versions = this.redis.multi();
    for (const group of groups) {
      versions.incr(cacheVersionKey(group)).expire(cacheVersionKey(group), CACHE_TTL_SECONDS);
    }
    await versions.exec();
    for (const group of groups) {
      const stream = this.redis.scanStream({ match: `${group}:*`, count: 100 });
      for await (const found of stream as AsyncIterable<string[]>) {
        const entries = found.filter((key) => key !== cacheVersionKey(group));
        if (entries.length > 0) await this.redis.del(...entries);
      }
    }
  }

  async forget(...keys: string[]): Promise<void> {
    if (keys.length > 0) await this.redis.del(...keys, ...keys.map(cacheVersionKey));
  }
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
