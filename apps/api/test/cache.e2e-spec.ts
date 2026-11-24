import { randomUUID } from 'node:crypto';
import { Redis } from 'ioredis';
import { cacheVersionKey, RedisCache } from '../src/cache/cache';
import { requireEnv } from '../src/env';

/** The cache in real Redis (architecture.md, "Redis"; spec 008/R5). */
describe('RedisCache (real Redis)', () => {
  let redis: Redis;
  let cache: RedisCache;

  beforeAll(() => {
    redis = new Redis(requireEnv('REDIS_URL'), { maxRetriesPerRequest: 1 });
    cache = new RedisCache(redis);
  });

  afterAll(async () => {
    await redis.quit();
  });

  /** A key no other test uses. Each test deletes its keys at the end. */
  const keys: string[] = [];
  function newKey(): string {
    const key = `cache:test:${randomUUID()}`;
    keys.push(key, cacheVersionKey(key));
    return key;
  }

  afterEach(async () => {
    const used = keys.splice(0);
    if (used.length > 0) await redis.del(...used);
  });

  it('loads once, then serves the stored value for at most 10 minutes', async () => {
    const key = newKey();
    const load = jest.fn(() => Promise.resolve({ sessions: 3 }));

    expect(await cache.remember(key, load)).toEqual({ sessions: 3 });
    expect(await cache.remember(key, load)).toEqual({ sessions: 3 });

    expect(load).toHaveBeenCalledTimes(1);
    const ttl = await redis.ttl(key);
    expect(ttl).toBeGreaterThan(0);
    expect(ttl).toBeLessThanOrEqual(600);
  });

  it('loads again after a delete', async () => {
    const key = newKey();
    await cache.remember(key, () => Promise.resolve('old'));

    await cache.delete(key);

    expect(await cache.remember(key, () => Promise.resolve('new'))).toBe('new');
    expect(await cache.remember(key, () => Promise.resolve('newer'))).toBe('new');
  });

  it('does not store a value whose load ran while the data changed', async () => {
    const key = newKey();

    // The data changes after the load read it: the change deletes the entry before the load stores its value.
    const loaded = await cache.remember(key, async () => {
      await cache.delete(key);
      return 'old';
    });

    expect(loaded).toBe('old');
    expect(await redis.exists(key)).toBe(0);
    expect(await cache.remember(key, () => Promise.resolve('new'))).toBe('new');
    expect(await cache.remember(key, () => Promise.resolve('newer'))).toBe('new');
  });

  it('forget leaves no key of the entry', async () => {
    const key = newKey();
    await cache.remember(key, () => Promise.resolve('value'));
    await cache.delete(key);
    await cache.remember(key, () => Promise.resolve('value'));

    await cache.forget(key);

    expect(await redis.exists(key, cacheVersionKey(key))).toBe(0);
  });

  describe('groups', () => {
    /** A group no other test uses, with its version key registered for the cleanup. */
    function newGroup(): string {
      const group = `cache:test-group:${randomUUID()}`;
      keys.push(cacheVersionKey(group));
      return group;
    }

    it('deleteGroup deletes every entry of the group and keeps other entries', async () => {
      const group = newGroup();
      const first = `${group}:a`;
      const second = `${group}:b`;
      const outside = newKey();
      keys.push(first, second, cacheVersionKey(first), cacheVersionKey(second));
      await cache.remember(first, () => Promise.resolve('old a'), group);
      await cache.remember(second, () => Promise.resolve('old b'), group);
      await cache.remember(outside, () => Promise.resolve('outside'));

      await cache.deleteGroup(group);

      expect(await cache.remember(first, () => Promise.resolve('new a'), group)).toBe('new a');
      expect(await cache.remember(second, () => Promise.resolve('new b'), group)).toBe('new b');
      expect(await cache.remember(outside, () => Promise.resolve('changed'))).toBe('outside');
    });

    it('does not store a value whose load ran while its group changed', async () => {
      const group = newGroup();
      const key = `${group}:a`;
      keys.push(key, cacheVersionKey(key));

      // The entry does not exist yet, so only the group version can tell the load that the data changed.
      const loaded = await cache.remember(
        key,
        async () => {
          await cache.deleteGroup(group);
          return 'old';
        },
        group,
      );

      expect(loaded).toBe('old');
      expect(await cache.remember(key, () => Promise.resolve('new'), group)).toBe('new');
      expect(await cache.remember(key, () => Promise.resolve('newer'), group)).toBe('new');
    });

    it('deleteGroup of several groups deletes the entries of each', async () => {
      const groups = [newGroup(), newGroup()];
      const entries = groups.map((group) => `${group}:a`);
      keys.push(...entries, ...entries.map(cacheVersionKey));
      for (const [index, entry] of entries.entries()) {
        await cache.remember(entry, () => Promise.resolve('old'), groups[index]);
      }

      await cache.deleteGroup(...groups);

      for (const [index, entry] of entries.entries()) {
        expect(await cache.remember(entry, () => Promise.resolve('new'), groups[index])).toBe('new');
      }
    });

    it('counts up a group version that never expires', async () => {
      const group = newGroup();

      await cache.deleteGroup(group);
      await cache.deleteGroup(group);

      expect(await redis.get(cacheVersionKey(group))).toBe('2');
      expect(await redis.ttl(cacheVersionKey(group))).toBe(-1);
    });

    it('loads again when an entry of a group has no group version, for example from before groups existed', async () => {
      const group = newGroup();
      const key = `${group}:a`;
      keys.push(key, cacheVersionKey(key));
      await redis.set(key, JSON.stringify({ sessions: 1 }), 'EX', 60);

      expect(await cache.remember(key, () => Promise.resolve({ sessions: 2 }), group)).toEqual({ sessions: 2 });
      expect(await cache.remember(key, () => Promise.resolve({ sessions: 3 }), group)).toEqual({ sessions: 2 });
    });
  });

  it('loads from the source when the stored value is not valid JSON', async () => {
    const key = newKey();
    await redis.set(key, '{broken', 'EX', 60);

    expect(await cache.remember(key, () => Promise.resolve('fresh'))).toBe('fresh');
  });
});
