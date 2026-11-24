---
id: T10
title: Admin - task catalog
type: AFK
status: in-review
iteration: 2
wave: 2
group: W2-A
blocked_by: [T05]
specs: ["002"]
stories: ["002/US3"]
integration: ""
---

# T10: Admin - task catalog

## Goal

An admin creates, edits, archives and restores tasks, with hidden notes for the interviewer. A regular user cannot.

## Scope

- Spec requirements: `002/R3` (validation), `002/R6`, `002/R7`, `002/R10`.
- api: roles guard, `GET|POST /api/tasks`, `PUT|DELETE /api/tasks/:id` with archive and restore, first admin from an environment variable in the seed.
- web: admin panel from artboard "4. Panel admina": active task count, catalog table with search, mode filter and "Pokaż archiwalne", task form with errors next to fields, archive toast with "Cofnij". Admin route open only to admins.

## Out of scope

- Users section and user count (T17). Cache (T21).

## Acceptance criteria

- [x] `002/A2`: Admin creates (201) and edits (200) a task; invalid data gives 400 with details.
- [x] `002/A3`: A `USER` gets 403 on every admin task operation.
- [x] `002/A4`: Archived task is not listed or drawn; restore brings it back.
- [x] `002/A10`: Seed gives the admin email the `ADMIN` role.
- [x] `002/A12`: Manual: create, edit, archive with "Cofnij", archived filter; `USER` cannot open the panel.

## Test boundaries

- Endpoints through supertest with real PostgreSQL, logged in as `USER` and as `ADMIN`.
- Task form validation through Vitest.

## Files and hotspots

- `apps/api/src/catalog` (admin controller), `apps/api/src/common` (roles guard), admin page in `apps/web`.

## Handoff

- Date: 2026-11-24
- Branch: ticket/T10-admin-catalog
- State: done and verified. Merged with `claude/dazzling-fermi-8j2bpc` at 152388c (T09, T19); all acceptance criteria ticked.

### Behaviour
- `GET /api/tasks` (admin): paginated `{ items, total, page, limit }`, ordered by `number`, filters `mode`, `level`, `archived`, `search` (title, any letter case), `page`, `limit` (1 to 100, default 20). Items have hidden notes, `archived`, `sessionCount` and `averageScore` (`002/R6`).
- `POST /api/tasks` creates a task (201). `PUT /api/tasks/:id` changes any subset of fields (200). Both validate `002/R3`; a 400 has one `details` entry per bad field. `null` is rejected (`002/R3`).
- `DELETE /api/tasks/:id` archives (204). The task stays, old sessions keep it, it is never drawn, and it is not in `GET /api/tasks/available`. `PUT` with `{ "archived": false }` restores it (`002/R7`). Unknown id: 404 `Task not found`.
- A `USER` gets 403 `Role ADMIN required` on all four operations, before validation and before the task lookup (`002/R6`).
- The seed gives the registered user with `ADMIN_EMAIL` (any letter case) the `ADMIN` role. Without the variable, or without such a user, nothing changes (`002/R10`).
- The seed recognises its tasks by a new `Task.seedKey`, so a renamed or archived seed task is never added again. Tasks from an older seed are marked by title on the first run.
- web: route `/admin`, only for `ADMIN`; a `USER` is sent to `/`. Panel from the spec text of artboard "4. Panel admina": "Aktywne zadania: N", catalog with search, mode filter, "Pokaż archiwalne", columns task, level, planned requirements, sessions, average score, actions "Edytuj" and "Archiwizuj" (or "Przywróć"), pages of 20, archive toast with "Cofnij". Task form in a dialog: title, text, modes, level, expected topics (add and remove), planned requirements (3 to 4). Errors appear under each field, also for a 400 from the api.

### Changed modules
- `apps/api/src/common/roles.guard.ts`: `@Roles(...)` and `RolesGuard` (runs after the global `AuthGuard`).
- `apps/api/src/catalog/tasks-admin.controller.ts`, `tasks-admin.service.ts`, `tasks-admin.dto.ts`: admin endpoints, list query, validation. `catalog.module.ts` registers them next to T09's `AvailableTasksController`. The list uses `Page` from T09's `common/pagination.ts`.
- `apps/api/src/catalog/seed-tasks.ts`: match by `seedKey`. `apps/api/prisma/schema.prisma` and migration `20261124185506_add_task_seed_key`: `Task.seedKey String? @unique`.
- `apps/api/src/seed.ts`: exports `runSeed(prisma, env)` (tasks, then `ADMIN_EMAIL`); runs `main()` only when executed directly.
- `apps/web/src/pages/AdminPage.tsx`, `apps/web/src/admin/TaskCatalog.tsx`, `TaskForm.tsx`, `task-validation.ts`: panel, catalog, form, client rules. `apps/web/src/api.ts`: types and calls. `apps/web/src/App.tsx`: one `/admin` route. T09's "Panel admina" link on the home page opens it.
- `.env.example`, `docker-compose.yml`: `ADMIN_EMAIL`. `docs/api.md`: admin task contract. `docs/architecture.md`: status, seed key, Docker seed. `CLAUDE.md`: seed command row.

### Tests
- `apps/api/test/admin-tasks.e2e-spec.ts` (supertest, real PostgreSQL and Redis):
  - A2: "creates a task with valid data (201) and returns it with the hidden notes", "edits a task (200) and returns the changed task", "returns 400 with one details entry per bad field" (POST and PUT), "returns 400 for ..." (no mode, unknown mode key, 2 and 5 planned requirements, 301 characters, 11 topics, long title and text, blank title, no level), "returns 404 for an unknown task id" (PUT and DELETE).
  - A3: "returns 403 on GET /api/tasks", "returns 403 on POST, PUT and DELETE and changes nothing", "returns 403 before validation, also for invalid data and an unknown id", "returns 401 without login".
  - A4: "archives the task (204) so it is not listed for users and never drawn, keeps its old sessions, and PUT archived false brings it back". It checks `GET /api/tasks/available?level=SENIOR&status=NEW` before, after archive and after restore, and draws with a user who solved every other SENIOR task (so this task is always drawn when it is active).
  - The suite deletes its own tasks in `afterAll` (every title holds a suite token), because `available-tasks.e2e-spec.ts` reads only the first 100 active tasks.
  - List: "returns active and archived tasks with hidden notes, usage and the page, ordered by number", "filters by archived, level and mode", "returns the requested page", "returns 400 with one details entry per bad query parameter".
- `apps/api/test/seed.e2e-spec.ts`: A10 "gives the user with the ADMIN_EMAIL address the ADMIN role, in any letter case", "keeps the ADMIN role when it runs again", "changes no role without ADMIN_EMAIL or when no user has that address". Seed key: "does not add a seed task again after an admin renamed it", "marks a seed task from before seed keys existed instead of adding it again".
- `apps/web/src/admin/task-validation.test.ts`: form rules and Polish messages (A2, client side).
- `apps/web/src/pages/AdminPage.test.tsx` (in-memory fake api): count and table, search, mode filter and "Pokaż archiwalne", empty message, archive toast and "Cofnij", "Przywróć", paging, empty last page after archive, modes load error, errors next to fields, create, edit with PUT, 400 from the api next to the field (A12).
- `apps/web/src/App.test.tsx`: "opens the admin panel at /admin for an admin", "opens the admin panel from the \"Panel admina\" link on the home page", "sends a USER from /admin to the home page without calling the admin api" (A12).

### Verification
After the merge with 152388c (T09, T19):
- `prisma migrate deploy` on `productlab_t10`: no pending migrations. `20261124185506_add_task_seed_key` is the last of the 3 migrations; 152388c added none.
- `pnpm --filter api typecheck`, `lint`, `build`: exit 0. `pnpm --filter api test`: 48 of 48 passed (10 suites). `prisma:check`: "No difference detected."
- `pnpm --filter api test:e2e` (`productlab_t10`, Redis index 10): 132 of 132 passed (13 suites) in 4 of 5 runs. 1 run had 1 failure in T05's "returns the full state of an own session, without the hidden notes" (join gave NOT_FOUND); see "Open issues".
- `pnpm --filter web test`: 89 of 89 passed (10 files). `typecheck`, `lint`: exit 0. `build`: built.

Before the merge:
- `pnpm --filter api test`: 47 of 47 passed (10 suites).
- `pnpm --filter api test:e2e` with `DATABASE_URL=.../productlab_t10`, `REDIS_URL=redis://localhost:6379/10`: 100 of 100 passed (9 suites), twice in a row.
- `pnpm --filter api typecheck`: exit 0. `pnpm --filter api lint`: exit 0. `pnpm --filter api prisma:check`: "No difference detected." `pnpm --filter api build`: exit 0.
- Fresh database: `prisma migrate deploy` applied all 3 migrations; `node dist/seed.js` added 6 tasks, a second run added 0.
- `pnpm --filter web test`: 57 of 57 passed (6 files) in 3 runs in a row. One earlier run had 1 failure in the T05 test "opens the session screen at /sessions/:id and joins that session" (1 s `findBy` timeout under load); T10 does not touch that screen.
- `pnpm --filter web typecheck`: exit 0. `pnpm --filter web lint`: exit 0. `pnpm --filter web build`: built.
- Mutation checks: allowing 5 planned requirements failed "returns 400 for 5 planned requirements". `@Roles('ADMIN', 'USER')` failed the 3 USER tests. Always sending no `archived` filter failed 3 web tests. Skipping the client validation failed the form error test.
- Manual (A12), Playwright against `node dist/main.js` (port 3010) and the Vite dev server (port 5110), no Docker: a new user opening `/admin` lands on `/`. `node dist/seed.js` with that email printed "the ADMIN_EMAIL user has the ADMIN role"; then `/admin` opened with "Aktywne zadania: 80". "Zapisz" with title "ab" showed 6 Polish errors under the fields. A valid task was created and found by search; "Edytuj" showed the saved title; adding a 4th requirement changed the row to 4. "Archiwizuj" showed the toast "Zarchiwizowano zadanie „…”." with "Cofnij", and the filtered list was empty; "Cofnij" brought the task back. With "Pokaż archiwalne" the archived row showed "Archiwalne" and "Przywróć"; "Przywróć" restored it. A second user opening `/admin` landed on `/`, and `fetch('/api/tasks')` from that user returned 403.
- At 360 px the first check found a horizontal page scroll (the `sr-only` "Akcje" header was positioned outside the table scroll box). Fixed with `relative` on the scroll box; the second check showed no page scroll. The table scrolls inside its box.
- The claude.ai UI prototype was not reachable from the container. The panel follows the spec text for artboard "4. Panel admina", not the artboard. The author should compare them.
- `/code-review` (medium) found 7 issues. Fixed: seed duplicates after a rename (seed key), empty last page after an archive, search longer than 120 characters, silent modes load error. Not fixed: see "Open issues".

### Open issues
- Flaky e2e between T09 and T05 (not T10 code): `available-tasks.e2e-spec.ts` creates active MID tasks and in `afterAll` deletes them with their sessions. `live-session.e2e-spec.ts` and `sessions.e2e-spec.ts` draw MID tasks at the same time, so a live session can be drawn on a T09 test task and deleted under it (seen once in 5 runs). It is more likely now that the database holds only the 6 seed tasks. Possible fix in T09's test: delete only the sessions of its own users, and archive its tasks instead of deleting the ones that other users' sessions use.
- Before the merge, my admin suite left its tasks in the database. With more than 100 active tasks, T09's "shows SOLVED ..." test failed, because it reads only the first 100. The suite now deletes its tasks; I also removed 151 old test tasks from `productlab_t10`.
- `ADMIN_EMAIL` stays effective: Docker runs the seed at every start, so a demoted `ADMIN_EMAIL` user becomes admin again after a restart. Documented in `docs/api.md` and `.env.example` ("remove the value once the first admin exists"). The author may prefer "only when no admin exists".
- The seed promotes only a registered user. The first admin must register, then run the seed again or restart `api`. No password is read from the environment.
- The spec gives no length for one expected topic. The api allows 1 to 100 characters. The author may change it.
- The api checks raw lengths and stores texts as sent; the web form trims before sending. A direct api client can store a title like " ab". Small.
- `averageScore` is always null: there is no evaluation yet (T12).
- `PUT /api/tasks/:id` accepts a partial body (any subset of fields). The spec needs this for `{ "archived": false }`. `docs/api.md` says so.
- New migration `20261124185506_add_task_seed_key`. If another ticket adds a migration in parallel, check the order after the merge.
- Tailwind in the dev server also scans files of other worktrees under the repository (Vite logged updates for files that are not on this branch). It did not affect the check.

### For the next agents
- Roles: `@UseGuards(RolesGuard)` plus `@Roles('ADMIN')` from `apps/api/src/common/roles.guard.ts`, on a controller or a handler. The 403 message is `Role ADMIN required`. T17: use it for `GET /api/users` and `PUT /api/users/:id/role`.
- The role comes from the database on each request (`AuthService.authenticate` reads the user), so a role change by T17 works on the next request without a new login.
- T17: the users section and the user count go into `apps/web/src/pages/AdminPage.tsx`, next to "Aktywne zadania" (the counts row) and after `<TaskCatalog />`.
- T17: `runSeed` re-promotes the `ADMIN_EMAIL` user at every start (see "Open issues").
- T21: cache the admin list in `TasksAdminService.list` and delete the task list entries in `create`, `update` and `archive` (`apps/api/src/catalog/tasks-admin.service.ts`). The list query has `search`, `page` and `limit`, so the cache key must hold all query fields.
- T12: fill `averageScore` in `toAdminTaskView` (`tasks-admin.service.ts`) from the evaluations.
- T09: keep `GET /api/tasks/available` in its own controller (or a handler without `@Roles`). `TasksAdminController` has `@Roles('ADMIN')` on the class, and its paths are `''` and `':id'` (PUT and DELETE only), so `GET /api/tasks/available` does not clash.
- Tests: an admin in e2e is `registerUser(app)` plus `prisma.user.update({ data: { role: 'ADMIN' } })`. Admin tests create SENIOR tasks only, because `sessions.e2e-spec.ts` draws JUNIOR tasks with exact expectations in parallel. A test task that must never be drawn should be created already archived.
- web: `api.adminTasks`, `api.createTask`, `api.updateTask`, `api.archiveTask` and types `AdminTask`, `TaskInput`, `Page` in `apps/web/src/api.ts`.
