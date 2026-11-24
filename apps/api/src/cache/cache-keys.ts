/**
 * Names of the cache entries in Redis (architecture.md, "Redis"). Every
 * entry that belongs to one user is listed in `userCacheKeys`, so the
 * account delete removes it (spec 001/R9).
 */

/** GET /api/progress of one user (spec 008/R5). */
export function progressCacheKey(userId: string): string {
  return `cache:progress:${userId}`;
}

/** Every cache entry of one user. Add a new per-user key here. */
export function userCacheKeys(userId: string): string[] {
  return [progressCacheKey(userId)];
}
