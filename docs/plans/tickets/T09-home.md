---
id: T09
title: Home - task list and quick start
type: AFK
status: done
iteration: 1
wave: 2
group: W2-A
blocked_by: [T05]
specs: ["002", "003"]
stories: ["002/US2", "003/US1", "003/US2", "003/US5"]
integration: ""
---

# T09: Home - task list and quick start

## Goal

The user sees the tasks with their status and best score, starts a session on a chosen task or with quick start, and is taken back to an active session.

## Scope

- Spec requirements: `002/R5`, `003/R2`.
- api: `GET /api/tasks/available` with own status and best score, `taskId` in `POST /api/sessions`.
- web: home page from artboard "2. Strona główna" with the tabs "Zadania" and "Szybki start", the task dialog, "Losuj z listy", the active session banner, and the "Panel admina" button for admins (the panel is T10).

## Out of scope

- Tabs "Historia" (T13) and "Postępy" (T18). Language and live notes controls (T20). Cache (T21).

## Acceptance criteria

- [x] `002/A6`: Own status `SOLVED`, `TRIED`, `NEW` and best score are right; no hidden notes. The best score part moved to T12 on 2026-11-24, because the `Evaluation` table comes with T12.
- [x] `002/A7`: Filters `mode`, `level`, `status` work.
- [x] `002/A11`: Manual: filters, search, "Losuj z listy" and the solved counter.
- [x] `003/A2`: Task without the mode gives 400; archived task gives 404.
- [x] `003/A8`: Manual: task dialog and quick start open the brief; "Wróć" leaves no active session.
- [x] `003/A9`: Manual: active session banner opens the session.

## Test boundaries

- `GET /api/tasks/available` through supertest with real PostgreSQL.
- Home page behaviour through Vitest with a mocked API.

## Files and hotspots

- `apps/api/src/catalog`, `apps/api/src/sessions` (create), home page in `apps/web`.

## Handoff

- Date: 2026-11-24
- Branch: ticket/T09-home
- State: done and verified, except the best score part of `002/A6` (waits for T12, see "Open issues")

### Behaviour
- `GET /api/tasks/available` returns the active tasks with `{ id, number, title, text, modes, level, status, bestScore }`, ordered by task number, paginated `{ items, total, page, limit }` (`002/R5`).
- Own status: `NEW` (no session), `TRIED` (sessions, none `COMPLETED`), `SOLVED` (at least one `COMPLETED`). Archived tasks are not listed. Hidden notes are never in the response (`002/R5`, `002/R7`).
- `bestScore` is always null. The `Evaluation` table does not exist yet (T12).
- Filters `mode`, `level` and `status` work. Unknown values, unknown fields, `page` outside 1 to 10000 and `limit` outside 1 to 100 give 400 with one `details` entry per field.
- `POST /api/sessions` accepts `taskId` (a UUID). The task must be active (404 `Task not found`) and support the mode (400 `The task does not support this mode`). The session level is the task level. The 409 check for an active session comes first (`003/R2`, `003/R5`).
- `GET /api/sessions` returns own sessions, newest first, with a comma-separated `status` filter, paginated. Item: `{ id, status, mode, level, language, createdAt, task: { id, number, title }, overallScore }`; `overallScore` is null (T12). The home page uses `?status=CREATED,IN_PROGRESS&limit=1` for the banner (`003/R5`, part of `008/R1`).
- web: the home page (artboard "2. Strona główna") has the tabs "Zadania" (default) and "Szybki start". Both panels stay mounted, so a tab keeps its data and filters.
- Tab "Zadania": counter "Rozwiązane X z Y" over all tasks (not the filtered list), search in title and text, filters Tryb, Poziom and Status, table with status, "N. title", modes, level and best score ("66/100" or "—"), "Losuj z listy" (opens the dialog of a random task from the filtered list; disabled when the list is empty), "Brak zadań dla tych filtrów.". The page loads every page of the list (`limit=100`) and filters in the browser.
- Task dialog: title, level, own status, text, mode choice (only the task's modes that `GET /api/modes` knows, with phases and time), summary line, "Anuluj", Escape, "Rozpocznij sesję". It sends `{ mode, level: task.level, taskId }`. A 409 opens the active session. A 404 and the mode 400 show Polish messages in the dialog (`003/R2`).
- Tab "Szybki start": every mode from `GET /api/modes` with phases and time, level, summary, "Wylosuj i zacznij". Language and live notes stay hidden (iteration 1, T20).
- Banner "Masz aktywną sesję: <title>" with the link "Wróć do sesji" when a `CREATED` or `IN_PROGRESS` session exists. No banner when the request fails (`003/R5`).
- Header: "Panel admina" link to `/admin`, only for `ADMIN` (`002`, "User interface").

### Changed modules
- `apps/api/src/catalog/available-tasks.{controller,service,dto}.ts` (new): the user task list. Registered in `catalog.module.ts`.
- `apps/api/src/catalog/catalog.service.ts`: `chosenTask(taskId, mode, db)` next to `drawTask`.
- `apps/api/src/sessions/sessions.dto.ts`: `taskId` in `CreateSessionDto`, new `SessionListQuery`. `sessions.service.ts`: one line picks `chosenTask` or `drawTask`.
- `apps/api/src/sessions/session-list.service.ts` (new) and `GET` in `sessions.controller.ts`: own session list.
- `apps/api/src/common/pagination.ts` (new): `PageQuery`, `Page<T>`, `pageOf`. `common/validation.ts`: `createValidationPipe({ transform: true })` for query DTOs.
- `apps/web/src/home/` (new): `TaskListTab`, `TaskDialog`, `QuickStartTab`, `ModeChoice`, `ActiveSessionBanner`, `use-start-session.ts`, test helpers.
- `apps/web/src/pages/HomePage.tsx`: header with "Panel admina", banner, tabs. `api.ts`: types `Page`, `AvailableTask`, `OwnTaskStatus`, `SessionListItem`, `taskId`, calls `availableTasks`, `activeSessions`, `allAvailableTasks()`. `labels.ts`: `ownTaskStatusLabels`.
- `docs/api.md`: both new GET contracts, `taskId` rules, page limits. `docs/architecture.md`: status line.

### Tests
- `apps/api/test/available-tasks.e2e-spec.ts`: `002/A6` "shows SOLVED for a task with a COMPLETED session, TRIED for an ABANDONED one and NEW otherwise, without hidden notes" (asserts `bestScore: null`, not 66). `002/A7` "filters by mode, level and own status, and returns only matching tasks". Also archived, pagination, defaults, 400 details, 401.
- `apps/api/test/session-task-choice.e2e-spec.ts`: `003/A2` "returns 400 when the task does not support the mode, and creates nothing", "returns 404 for an archived task, and creates nothing". Also chosen task with its level (201), unknown id 404, non-UUID 400, 409 before the task check.
- `apps/api/test/session-list.e2e-spec.ts`: status filter, newest first, own sessions only, 400 for an unknown status and for `page` above 10000, 401.
- `apps/web/src/home/TaskList.test.tsx`: list, counter, all pages loaded, filters, search, empty message, "Losuj z listy", dialog opens, tab switch keeps filters, load error.
- `apps/web/src/home/TaskDialog.test.tsx`: content and modes, create with `taskId`, mode choice, first known mode chosen, 409, 404, mode 400 versus other 400, "Anuluj" and Escape.
- `apps/web/src/home/ActiveSessionBanner.test.tsx`: `003/A9` banner opens the session; no banner without a session or on error.
- `apps/web/src/pages/HomePage.test.tsx`: "Panel admina" for admin only; quick start mode, level, 409, 404, defaults.

### Verification
- `pnpm --filter api test`: 47 of 47 passed (10 suites). `pnpm --filter api typecheck`: exit 0. `pnpm --filter api lint`: no problems.
- `pnpm --filter api test:e2e` with `DATABASE_URL=.../productlab_t09`, `REDIS_URL=redis://localhost:6379/9`: 88 of 88 passed (10 suites). `pnpm --filter api prisma:check`: "No difference detected." No schema change.
- `pnpm --filter web test`: 55 of 55 passed (7 files). `pnpm --filter web typecheck`: exit 0. `pnpm --filter web lint`: exit 0. `pnpm --filter web build`: built.
- Mutation checks: each of these made matching tests fail: no `taskId` in the dialog request, a banner that never shows, a wrong solved counter, `ownStatus` keyed on `ABANDONED`, no status filter, no mode check, archived task accepted.
- Manual (Playwright against `node dist/main.js` on port 3009 and the Vite dev server on port 5109; run before and after the review fixes; the same result both times). User with one solved and one tried seed task: "Rozwiązane 1 z 6", statuses Rozwiązane, Nowe ×4, Próbowane. Level Senior gives 2 rows, status Rozwiązane 1, Próbowane 1, search "czat" 1, a nonsense search shows "Brak zadań dla tych filtrów." and disables "Losuj z listy". "Losuj z listy" with level Junior opened a Junior task. Task dialog "Rozpocznij sesję" opened the brief with that task, the phase, 15 min and the clock note. "Wróć" returned home with 0 active sessions and no banner (`003/A8`). Quick start Senior opened the brief with a Senior task. Back on `/` the banner "Masz aktywną sesję: Czat dla zespołów" showed, and "Wróć do sesji" opened the same session (`003/A9`). The dialog with an active session opened that session (409). At 360 px the home page, the dialog (full width, bottom sheet) and quick start have no horizontal scroll. "Panel admina" is hidden for USER and visible for ADMIN.
- The UI prototype on claude.ai was not reachable. The screens follow the spec text for artboard "2. Strona główna", not the artboard. The author should compare them.
- `/code-review` (medium) on the branch found 9 items. Fixed: dialog default mode, mode message only for the API's mode 400, `page` above 10000 gave 500, tabs reloaded the list and lost filters, dialog focus on re-render, architecture status line. Kept: see "Open issues".

### Open issues
- `002/A6` best score is not proven: there is no `Evaluation` table (T12 owns it; T10 may also need scores). `bestScore` and `overallScore` are always null. T12 must fill them and add the "score 66" case to `available-tasks.e2e-spec.ts`. The criterion stays unticked.
- "Panel admina" links to `/admin`. Until T10 adds that route, the `*` route sends the admin back to `/`.
- `apps/web/src/App.test.tsx` "opens the session screen at /sessions/:id and joins that session" (T05) failed 2 times in about 12 full runs under CPU load from other agents. It passed 8 of 8 alone. It waits with the default 1 s `findBy` timeout. Not changed (T05 code, the session screen is changed by T06, T07, T08, T15).
- With `taskId`, `level` is still required by the DTO (spec 003/R1) but not used. The web sends the task level.
- A `CREATED` session counts as a session for `TRIED`. "Wróć" deletes it, so this only shows while a brief is open.
- `apps/web/src/home/SessionRouteProbe.tsx` is a test-only component in `src` (the lint rule `react-refresh/only-export-components` forbids it in the helpers file). Vite does not bundle it.

### For the next agents
- T13 (history): extend `SessionListService.list` and `SessionListItem` in `apps/api/src/sessions/session-list.service.ts`; pagination and the `status` list filter already work. Add the tab to `TABS` in `apps/web/src/pages/HomePage.tsx` and a panel next to the others (every panel stays mounted, so a tab loads its data on page load). Reuse `Page<T>` and `SessionListItem` in `apps/web/src/api.ts`.
- T18 (progress): same tab pattern. "Solved tasks and number of active tasks" can reuse `AvailableTasksService` (`apps/api/src/catalog`), which already computes own status.
- T20 (language, live notes): add the controls to `TaskDialog.tsx` and `QuickStartTab.tsx`; both call `useStartSession().start(input)` with `CreateSessionInput`, which already has `language` and `liveNotes`.
- T21 (cache): `AvailableTasksService.list(userId, filter)` reads PostgreSQL every time; it loads all active tasks plus one `groupBy` of the user's sessions, then filters by status and paginates in memory. Cache per user (and per filter, or cache the unfiltered list and filter after). A task change and a new result of the user must delete the entry. The web always asks `?page=N&limit=100` with no filters.
- T22 (mobile): the task table hides the modes and level columns below `sm`. The dialog is a bottom sheet below `sm`.
- T12: fill `bestScore` (max overall score of the user's sessions on the task) and `overallScore`.
- Query DTOs: use `@Query(createValidationPipe({ transform: true }))` and extend `PageQuery` from `apps/api/src/common/pagination.ts`. Without `transform`, the handler gets strings.
- Web tests for the home page: `stubHome(routes)` and `renderHome(user)` in `apps/web/src/home/home-test-helpers.tsx` stub every home request (`AVAILABLE_URL`, `ACTIVE_URL`, modes).
