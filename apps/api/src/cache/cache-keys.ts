/**
 * Names of the cache entries in Redis (architecture.md, "Redis"). Every
 * entry that belongs to one user is listed in `userCacheKeys`, so the
 * account delete removes it (spec 001/R9).
 */

/**
 * Groups of entries that one change deletes together with `Cache.deleteGroup`.
 * Every key of a group starts with `<group>:`.
 */
export const CacheGroup = {
  /** GET /api/progress of every user (spec 008/R5). */
  progress: 'cache:progress',
  /** GET /api/tasks/available of every user (spec 002/R9). */
  availableTasks: 'cache:available-tasks',
  /** GET /api/tasks (admin) for every query (spec 002/R9). */
  adminTasks: 'cache:admin-tasks',
} as const;

/** GET /api/progress of one user (spec 008/R5). */
export function progressCacheKey(userId: string): string {
  return `${CacheGroup.progress}:${userId}`;
}

/** All active tasks with the own status and best score of one user, before filters and pages (spec 002/R9). */
export function availableTasksCacheKey(userId: string): string {
  return `${CacheGroup.availableTasks}:${userId}`;
}

/** One page of the admin task list. The key holds every query field (spec 002/R9). */
export function adminTasksCacheKey(query: {
  mode?: string;
  level?: string;
  archived?: string;
  search?: string;
  page: number;
  limit: number;
}): string {
  const fields = [query.mode ?? null, query.level ?? null, query.archived ?? null, query.search ?? null, query.page, query.limit];
  return `${CacheGroup.adminTasks}:${JSON.stringify(fields)}`;
}

/** GET /api/modes. The definition version is part of the key, so new definitions never meet old entries (spec 002/R9). */
export function modesCacheKey(definitionVersion: string): string {
  return `cache:modes:${definitionVersion}`;
}

/** Every cache entry of one user. Add a new per-user key here. */
export function userCacheKeys(userId: string): string[] {
  return [progressCacheKey(userId), availableTasksCacheKey(userId)];
}
