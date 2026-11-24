---
id: T18
title: Progress view
type: AFK
status: in-review
iteration: 2
wave: 4
group: W4-A
blocked_by: [T09, T12]
specs: ["008"]
stories: ["008/US4"]
integration: ""
---

# T18: Progress view

## Goal

The user sees their progress: sessions, average score, solved tasks, points since the first session, and each criterion over time.

## Scope

- Spec requirements: `008/R4`, `008/R5`.
- api: `progress` module, `GET /api/progress`, the `Cache` interface in Redis (architecture.md, "Scaling path"), per-user progress cache deleted on a new result or a session delete.
- web: tab "Postępy" on the home page with tiles and the criteria chart. Draw the chart with plain SVG and Tailwind; a chart library needs the author's approval.

## Out of scope

- Caching of modes and task lists (T21).

## Acceptance criteria

- [x] `008/A4`: Results 58, 71, 66 give 3 sessions, average 65, change +8, score lists per criterion.
- [x] `008/A5`: Second call within 10 minutes comes from Redis; after a new result or delete, from PostgreSQL.
- [x] `008/A8`: Manual: tiles and chart match the API values.

## Test boundaries

- Progress calculation as a unit test; endpoint and cache through supertest with real PostgreSQL and Redis.

## Files and hotspots

- New `apps/api/src/progress` and `apps/api/src/cache`, home page tabs in `apps/web` (also changed by T13).

## Handoff

- Date: 2026-11-24
- Branch: ticket/T18-progress (from c4bf5ba)
- State: done and verified

### Behaviour
- `GET /api/progress` returns `{ sessions, averageScore, scoreChange, solvedTasks, activeTasks, criteria: [{ key, name, scores: [{ sessionId, date, score }] }] }` for the current user (`008/R4`). Only `COMPLETED` sessions (sessions with a result) count. `averageScore` is the rounded average overall score. `scoreChange` is the last overall score minus the first, by result date. Both are null without a result. `solvedTasks` counts active tasks with a `COMPLETED` session of the user (the `SOLVED` rule). `activeTasks` counts all active tasks. There is one score list per criterion key, in result date order. 401 without login.
- The answer is cached per user in Redis (`cache:progress:<userId>`) for at most 10 minutes (`008/R5`). A new result (`EvaluationService.saveResult`, after the commit), a session delete (`SessionsService.delete`) and an account delete remove it.
- A read that overlaps a change never stores old data. A delete counts up `<key>:version`. The read stores its value only when the version did not change while it read PostgreSQL (a Lua check-and-set).
- The cache never makes a read fail. A Redis read error or a broken JSON value falls back to PostgreSQL. A write error is logged. A cache error after a stored result or after a session delete is logged. It does not turn the result into `EVALUATION_FAILED` and does not give 500.
- web: tab "Postępy" on the home page (artboard "2. Strona główna", spec 008 "User interface"). Tiles "Sesje", "Średni wynik" (`X/100`), "Rozwiązane zadania" (`X/Y`) and "Punkty od pierwszej sesji" (`+8`, `−12` or `0`). Chart "Kryteria w kolejnych sesjach (1 do 5)" in plain SVG: one line per criterion over the sessions, y from 1 to 5, a point title with the date and the score. Below it: a legend with the last score and the change per criterion, and a table "Kryterium / Sesja 1..n" ("—" when a session did not score a criterion). Without a result the tiles show 0 and the text "Brak danych. Wykresy pojawią się po pierwszej ocenionej sesji." A load error shows an alert. Like the other tabs, the panel stays mounted and loads on page load.

### Changed modules
- `apps/api/src/cache/` (new): `cache.ts` (`Cache` port with `remember`, `delete`, `forget`; `RedisCache`; `CACHE_TTL_SECONDS` = 600; `cacheVersionKey`), `cache-keys.ts` (`progressCacheKey`, `userCacheKeys`), `cache.module.ts` (global).
- `apps/api/src/progress/` (new): `progress.ts` (pure calculation), `progress.service.ts` (Prisma reads behind the cache), `progress.controller.ts`, `progress.module.ts`. Registered in `app.module.ts` together with `CacheModule`.
- `apps/api/src/evaluation/evaluation.service.ts`: `saveResult` reads the session `userId` under the row lock and deletes the progress entry after the commit.
- `apps/api/src/sessions/sessions.service.ts`: `delete` deletes the progress entry after a successful delete (one call in the `count > 0` branch; T13 changes this method too).
- `apps/api/src/account/account.service.ts`: `cache.forget(...userCacheKeys(userId))` is the last step, after the login sessions end.
- `apps/web/src/home/ProgressTab.tsx` (new), `apps/web/src/pages/HomePage.tsx` (third tab), `apps/web/src/api.ts` (`Progress`, `api.progress`), `apps/web/src/home/home-test-helpers.tsx` (`PROGRESS_URL`, `emptyProgress`, default route in `stubHome`).
- Docs: `docs/api.md` (`GET /api/progress` contract and cache), `docs/architecture.md` (status, Cache dependency row, cache keys and the version guard, invalidation situations).

### Tests
- `apps/api/src/progress/progress.spec.ts` (unit): `008/A4` "gives 3 sessions, average 65, change +8 and one score list per criterion in date order for 58, 71, 66 (008/A4)". Also: no result, one result, a negative change, criteria that only some sessions scored.
- `apps/api/test/progress.e2e-spec.ts` (supertest, real PostgreSQL and Redis):
  - `008/A4`: "gives 3 sessions, average 65, change +8, solved and active tasks, and one score list per criterion in date order (008/A4)" (an ABANDONED session, an EVALUATION_FAILED session and another user's result do not count); "gives zero sessions, null average and change, and no criteria without a COMPLETED session"; "does not count a solved task that is archived"; "returns 401 without login".
  - `008/A5`: "serves a second call within 10 minutes from Redis, and the entry expires after at most 10 minutes"; "reads PostgreSQL again after the user gets a new result" (runs `EvaluationService.evaluate`); "reads PostgreSQL again after the user deletes a session"; "keeps the entry when a delete is refused"; "keeps the entries of users apart". The tests write a result straight to PostgreSQL. An answer that does not change proves it came from Redis.
- `apps/api/test/cache.e2e-spec.ts` (real Redis): one load and the TTL; a new load after a delete; "does not store a value whose load ran while the data changed"; `forget` leaves no key; broken JSON falls back to the source.
- `apps/api/test/account.e2e-spec.ts`: the A10 test now reads `/api/progress` before the delete and expects `cache:progress:<userId>` among the user's Redis keys. The existing "no Redis keys left" check proves that the delete removes it.
- `apps/web/src/home/ProgressTab.test.tsx`: tiles (`008/A8` in tests), a negative change, one line per criterion with its scores and the legend, the table, the gap for an unscored session, the empty state with 0 tiles, the load error.

### Verification
- `pnpm --filter api test`: 176 of 176 passed (23 suites).
- `pnpm --filter api test:e2e` with `DATABASE_URL=.../productlab_t18` and `REDIS_URL=redis://localhost:6379/7`: 266 of 266 passed (22 suites), after the review fixes. A full run before the review fixes: 261 of 261 (21 suites).
- `pnpm --filter api typecheck`: exit 0. `pnpm --filter api lint`: exit 0. `pnpm --filter api prisma:check`: "No difference detected." No schema change.
- `pnpm --filter web test`: 170 of 170 passed (17 files). `pnpm --filter web typecheck`: exit 0. `pnpm --filter web lint`: exit 0. `pnpm --filter web build`: built.
- RED first: the progress e2e tests failed with 404 before the module existed; the cache tests failed before the cache; the invalidation tests failed before the invalidation; the account A10 test failed (leftover `cache:progress:<id>`) before `AccountService` deleted the entry; the web tests failed before the tab existed.
- Mutation checks: no date sort in `calculateProgress` (the A4 unit test failed); a Lua script that always stores (the overlap test in `cache.e2e-spec.ts` failed).
- Manual `008/A8`: Playwright against `node dist/main.js` (port 3018) and Vite (port 5118), run again after the review fixes. A new user first saw the tiles 0, 0/100, 0/6, 0 and "Brak danych". I then wrote results 58, 71 and 66 (criteria 3/3/3, 4/4/4, 4/3/4) straight to PostgreSQL, so the cached empty answer was stale. Creating and deleting a session (201, 204) removed the entry. `GET /api/progress` then gave 3, 65, +8, 2/6 and the criteria lists [3,4,4], [3,4,3], [3,4,4]. The tab showed the same tiles ("3", "65/100", "2/6", "+8"), the same three lines in the chart, the legend 4/5 +1, 3/5 0, 4/5 +1 and the same table. At 360 px the page had no horizontal scroll (the table scrolls inside its box). Redis had `cache:progress:<userId>` with a TTL under 600 s.
- The UI prototype on claude.ai was not reachable. The tab follows the spec text for artboard "2. Strona główna", not the artboard. The author should compare them.
- `/code-review` (medium) found 6 items. Fixed: a read that overlaps a new result could store old data for 10 minutes (version guard); a Redis error after a session delete gave 500; the account delete ran the cache delete before it ended the login sessions (now last, with `forget`); a Redis read error or broken JSON failed the endpoint; an inline `style` for the legend dot (now an SVG circle). Not fixed: task changes, see "Open issues".

### Open issues
- An admin task create, archive or restore changes `activeTasks` and `solvedTasks`, but it does not delete the progress entries. The tile "Rozwiązane zadania" can be up to 10 minutes old. Spec 008/R5 names only a new result and a session delete; architecture.md says an entry is deleted when its data changes. Suggestion for T21, which adds invalidation on task changes: also delete every `cache:progress:*` entry (SCAN by prefix). The author may also accept the 10 minutes.
- A `GET /api/progress` that still runs when the account is deleted can write `cache:progress:<userId>` after the delete. The entry expires within 10 minutes. Very narrow; not handled.
- `DELETE /api/sessions/:id` still allows only `CREATED` sessions (T13 adds ended sessions). Deleting a `CREATED` session does not change progress, but it deletes the entry, as R5 says.
- Charts: plain SVG, no library. Lines that share a score are shifted by 3 px each, so all stay visible; the table has the exact numbers. 8 colours in a fixed order (Product Decomposition has 8 criteria).
- Spec A10 (300 ms p95 with 50 sessions) is not part of this ticket and was not measured.
- TDD order: I wrote `progress.ts` together with its unit test, and the `RedisCache` version guard before its test. The mutation checks show that these tests catch the main behaviours.

### For the next agents
- T21 (cache for modes and task lists): inject `Cache` (global, `apps/api/src/cache/cache.ts`). Read with `cache.remember(key, load)`. Delete with `cache.delete(...keys)` after the write commits. Add key builders to `cache-keys.ts`. A per-user key (for example the available tasks of a user) must also go into `userCacheKeys(userId)`, so the account delete removes it; `account.e2e-spec.ts` scans Redis for leftovers. A shared key (modes, admin task list) needs no entry there. `delete` also writes `<key>:version` for 10 minutes; `forget` removes both. A new result already deletes the progress entry in `EvaluationService.saveResult`; delete the available-tasks entry of the same user there too. Consider deleting all `cache:progress:*` entries on task changes (see "Open issues").
- T13 (history, merges before this ticket): expect conflicts in `sessions.service.ts` (`delete`: keep `cache.delete(progressCacheKey(userId))` after a successful delete, also for ended sessions), `HomePage.tsx` (`TABS`: add "Historia" next to "Postępy") and `home-test-helpers.tsx` (`stubHome` default routes: keep `PROGRESS_URL`).
- T22 (mobile): the progress tab has no page scroll at 360 px. The tiles are 2 per row below `sm`. The chart measures its width with `ResizeObserver`, so its text stays 12 px. The table scrolls inside its box.
- Home tests: `stubHome` answers `GET /api/progress` with `emptyProgress` by default. A test that renders `HomePage` with its own `stubFetch` (as `App.test.tsx` does) gets the load error alert in the hidden progress panel; that is harmless.
