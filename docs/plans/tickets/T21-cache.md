---
id: T21
title: Cache for modes and task lists
type: AFK
status: in-review
iteration: 2
wave: 5
group: W5-A
blocked_by: [T09, T10, T18]
specs: ["002"]
stories: ["002/US1", "002/US2"]
integration: ""
---

# T21: Cache for modes and task lists

## Goal

Catalog reads come from Redis and stay correct: an entry disappears when its data changes and expires after 10 minutes.

## Scope

- Spec requirements: `002/R9`.
- api: cache `GET /api/modes`, the admin task list and each user's available task list with the `Cache` interface from T18; invalidate on task create, edit, archive and restore, and on a new result of that user.

## Out of scope

- Progress cache (done in T18).

## Acceptance criteria

- [x] `002/A9`: Second available-task call within 10 minutes comes from Redis; after a task edit or a new result of that user, from PostgreSQL.

## Test boundaries

- Through supertest with real PostgreSQL and Redis; check the source with a spy on the repository.

## Files and hotspots

- `apps/api/src/catalog`, `apps/api/src/evaluation` (invalidation on a new result).

## Handoff

- Date: 2026-11-24
- Branch: ticket/T21-cache (from 026cfa2)
- State: done and verified

### Behaviour
- `GET /api/modes` is cached in Redis under `cache:modes:<definitionVersion>` for at most 10 minutes (`002/R9`).
- `GET /api/tasks/available` caches one entry per user (`cache:available-tasks:<userId>`): all active tasks with the own status and best score. Filters (`mode`, `level`, `status`) and pages apply to the cached list, so every filter and page shares one entry (`002/R9`).
- `GET /api/tasks` (admin) caches one entry per query (`cache:admin-tasks:<JSON of mode, level, archived, search, page, limit>`). Defaults are filled in first, so `?page=1` and no page share one entry (`002/R9`).
- A task create, edit, archive or restore deletes the admin lists, the available lists of all users and the progress of all users (T18 open issue: `activeTasks` and `solvedTasks` change).
- A new result deletes that user's available list and progress, and the admin lists (`averageScore`). Another user's entry stays.
- A new session and a session delete delete that user's available list (own status `NEW` and `TRIED`) and the admin lists (`sessionCount`). The session delete keeps T18's progress delete.
- An account delete forgets the user's available list (it is in `userCacheKeys`) and deletes the admin lists. A cache error there is logged and no longer gives 500.
- The api start deletes the task list and progress groups, because the seed runs before the start (Docker) and may add tasks.
- `Cache` has a group delete: `deleteGroup(...groups)` counts up `<group>:version` (no expiry) in one step. An entry read with `remember(key, load, group)` stores `{ groupVersion, value }`; an entry with an older group version counts as missing and expires within 10 minutes. No SCAN and no KEYS run. A load that overlaps a group delete stores its value under the old version, so it is never served.

### Changed modules
- `apps/api/src/cache/cache.ts`: `remember(key, load, group?)`, `deleteGroup(...groups)`.
- `apps/api/src/cache/cache-keys.ts`: `CacheGroup` (`progress`, `availableTasks`, `adminTasks`), `availableTasksCacheKey`, `adminTasksCacheKey`, `modesCacheKey`; `userCacheKeys` holds the available-tasks key.
- `apps/api/src/catalog/catalog.controller.ts`: modes through the cache.
- `apps/api/src/catalog/available-tasks.service.ts`: cached full list per user; filters in memory.
- `apps/api/src/catalog/tasks-admin.service.ts`: cached list per query; `afterTaskChange()` after create, update (also restore) and archive, and at application bootstrap.
- `apps/api/src/progress/progress.service.ts`: progress entries are in the `cache:progress` group.
- `apps/api/src/evaluation/evaluation.service.ts`: `saveResult` also deletes the available list and the admin lists.
- `apps/api/src/sessions/sessions.service.ts`: `create` and `delete` call a private `deleteCache` (logs errors, never 500).
- `apps/api/src/account/account.service.ts`: admin list group delete; cache errors are logged.
- Docs: `docs/api.md` (catalog cache section, progress invalidation on task changes), `docs/architecture.md` (status, Catalog to Cache dependency, groups, invalidation situations).

### Tests
- `apps/api/test/catalog-cache.e2e-spec.ts` (new; supertest, real PostgreSQL and Redis, a spy on `prisma.task.findMany` counts PostgreSQL reads):
  - `002/A9`: "serves a second call within 10 minutes from Redis, also with other filters and pages (002/A9)", "reads PostgreSQL again after a task edit (002/A9)", "reads PostgreSQL again after a new result of that user, and keeps the entry of another user (002/A9)".
  - Also: available list after task create, archive and restore; after a session create and delete; after an api start. Admin list: second call from Redis with one entry per query; after task create, edit, archive and restore; after a new session and a new result; after an account delete. Progress `activeTasks` after task create, archive and restore. Modes served from Redis with a TTL of at most 600 s.
- `apps/api/test/cache.e2e-spec.ts`: group delete deletes the group entries and keeps others; a load that overlaps a group delete is not served; several groups; the group version never expires; an entry without a group version (older format) is loaded again.
- `apps/api/test/account.e2e-spec.ts`: the A10 test reads `/api/tasks/available` before the delete and expects `cache:available-tasks:<userId>`; the existing scan proves the delete removes it.

### Verification
- `pnpm --filter api test`: 176 of 176 passed (23 suites).
- `pnpm --filter api test:e2e` with `DATABASE_URL=.../productlab_t21`, `REDIS_URL=redis://localhost:6379/8`: 283 of 283 passed (23 suites), 2 runs in a row after the review fixes. Before the review fixes: 280 of 280.
- `pnpm --filter api typecheck`: exit 0. `pnpm --filter api lint`: exit 0. `pnpm --filter api prisma:check`: "No difference detected." No schema change. `apps/web` is not changed.
- RED first: the cache group tests failed with `deleteGroup is not a function`; 5 of the catalog cache tests failed before the cache (spy counts, TTL -2 for modes, progress `activeTasks` 8 instead of 9); the account delete admin list test and the api start test failed before their fixes.
- Mutation checks, each made tests fail: no `availableTasksCacheKey` in `userCacheKeys` (account A10); no group version check on read (11 tests); no progress group on a task change (progress test); no available list delete in `saveResult` (A9 result test); no delete in session create (2 tests); earlier SCAN version: no group version in the store check (overlap test).
- After the suite, `productlab_t21` has no task of the suite and 6 active tasks.
- `/code-review` (medium) found 6 items. Fixed: the SCAN-based group delete also removed entry version keys (stale store possible) and scanned the whole keyspace on every session create and result (now a group version tag, O(1)); account delete could answer 500 on a cache error; seed tasks were not visible for up to 10 minutes after a start (the start deletes the groups). Not changed: entry version keys still expire after 10 minutes (T18 design, needs a load that overlaps the expiry); modes rely on the rule in `definitions.ts` that every definition change bumps `DEFINITION_VERSION`.

### Open issues
- Spec `002/R9` names only a task change and a new result. I also delete entries on a new session, a session delete and an account delete, because they change the own status, `sessionCount` and `averageScore` (architecture.md: "An entry is deleted when its data changes"). The author may confirm.
- The coordinator suggested SCAN by prefix for the progress entries. I used a group version tag instead: no keyspace scan on hot paths and no window in which an old entry is served. Old entries stay in Redis until they expire (at most 10 minutes) but are never read. Three keys `cache:progress:version`, `cache:available-tasks:version` and `cache:admin-tasks:version` live without expiry; they hold only a counter.
- `pnpm --filter api seed` run by hand while the api runs does not delete the cache; new seed tasks show after at most 10 minutes or after an api restart. The seed has no Redis client.
- `GET /api/modes` now makes a Redis round trip for data that is in memory; the spec asks for it.
- No manual browser check: the ticket has no screen; the behaviour is covered by e2e tests with real PostgreSQL and Redis.

### For the next agents
- To cache a new read: `cache.remember(key, load, group?)`. Put per-user keys in `userCacheKeys`. For a change that touches many entries, use `cache.deleteGroup(CacheGroup.x)`; for one entry, `cache.delete(key)`. Call both after the write commits and catch errors (log, no 500).
- T13 (history, session delete of ended sessions): keep the call `this.deleteCache(userId, progressCacheKey(userId), availableTasksCacheKey(userId))` in the `count > 0` branch of `SessionsService.delete`. It covers ended sessions too.
- T14 (multi-phase): changing definitions must bump `DEFINITION_VERSION`, otherwise `GET /api/modes` can serve the old modes for up to 10 minutes. `SessionsService.create` now calls `deleteCache` after the transaction; keep it when you change `create`.
- T16 (evaluation retry): a retry ends in `saveResult`, which already deletes the entries.
- Tests that write tasks or sessions straight to PostgreSQL bypass the invalidation. Read the list for the first time after the write, use a new user, or go through the api.
