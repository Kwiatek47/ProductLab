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

  it('loads from the source when the stored value is not valid JSON', async () => {
    const key = newKey();
    await redis.set(key, '{broken', 'EX', 60);

    expect(await cache.remember(key, () => Promise.resolve('fresh'))).toBe('fresh');
  });
});
