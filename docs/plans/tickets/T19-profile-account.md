---
id: T19
title: Profile edit and account delete
type: AFK
status: in-review
iteration: 2
wave: 2
group: W2-A
blocked_by: [T05]
specs: ["001"]
stories: ["001/US4", "001/US5"]
integration: ""
---

# T19: Profile edit and account delete

## Goal

The user changes their display name and default language, and deletes their account with all their data.

## Scope

- Spec requirements: `001/R8`, `001/R9`.
- api: `PUT /api/users/me`, `DELETE /api/users/me` with cascade delete, ending login sessions and any live session.
- web: profile dialog from the initials in the home header, account delete with confirmation.

## Out of scope

- Phone layout check (T22).

## Acceptance criteria

- [x] `001/A9`: `PUT /api/users/me` changes name and language; other language gives 400.
- [x] `001/A10`: After delete, no rows and no Redis keys of the user remain, and the old cookie gives 401.
- [x] `001/A16`: The only admin gets 409 on account delete.
- [x] `001/A13`: Manual: profile dialog changes the name; delete after confirmation ends on login.

## Test boundaries

- Endpoints through supertest with real PostgreSQL and Redis. The delete test creates a session with messages first and counts rows in every table after.

## Files and hotspots

- `apps/api/src/users`, home header in `apps/web`.
- Every model added later (T08, T12) must keep the cascade from `User` and `Session`. The delete test catches a missing cascade once those tickets merge.

## Handoff

- Date: 2026-11-24
- Branch: ticket/T19-profile-account
- State: done and verified

### Behaviour
- `PUT /api/users/me` with `{ displayName, defaultLanguage }` changes the profile and returns the user (200). Both fields are required. A language other than `PL` or `EN`, a missing field, a blank or 41-character name, or an unknown field gives 400 with one `details` entry (`001/R8`).
- `DELETE /api/users/me` deletes the user. PostgreSQL deletes their sessions, phases, messages and requirements in cascade. Then the api stops their running harness turns, deletes their live session state in Redis, and ends all their login sessions, which closes their sockets. The response is 204 and clears the cookie (`001/R9`).
- The only admin gets 409 `The only admin cannot delete the account`, and nothing is deleted. The check locks the user row and all admin rows in a fixed order, so two admins cannot both delete at the same time (`001/R12`).
- Redis keeps a set `user-login-sessions:<userId>` with the ids of the user's login sessions. A login adds its id and drops ids whose login session already expired. Each authenticated request adds its id again (also for login sessions created before this change). Logout removes its id.
- web: the initials in the home header are a button ("Profil: <name>") that opens the profile dialog: name, default conversation language (polski, angielski), "Zapisz", "Anuluj", Escape. "Usuń konto" shows a confirmation that says the delete cannot be undone ("Tak, usuń konto", "Nie, wróć"). After the delete the app shows the login page. A 409 shows "Jesteś jedynym administratorem. Najpierw nadaj rolę administratora innemu użytkownikowi."

### Changed modules
- `apps/api/src/account/` (new `AccountModule`): `AccountController` (`PUT` and `DELETE /api/users/me`), `UpdateProfileDto`, `AccountService` (account delete across users, auth, sessions and harness). A separate module because `AuthModule` imports `UsersModule`.
- `apps/api/src/users/users.service.ts`: `updateProfile`, `delete` (only-admin check, returns the ids of the deleted sessions).
- `apps/api/src/auth/login-session.store.ts`: per-user index set, Lua scripts for create (prune and add) and touch (extend and add), `deleteAllOfUser`. `auth.service.ts`: `endAllLoginSessions(userId)`.
- `apps/api/src/sessions/sessions.service.ts`: `forgetLiveStates(sessionIds)`. The live state rebuild now checks that the session still exists after it writes, so a turn that read the session just before an account delete leaves no key.
- `apps/api/src/harness/harness.service.ts`, `session-queue.ts`: `HarnessService.stop(sessionId)` and `SessionQueue.cancel(sessionId)`: a running interviewer call is dropped.
- `apps/web/src/pages/ProfileDialog.tsx` (new), `HomePage.tsx` (initials button, new props `onUserChange`, `onAccountDeleted`), `App.tsx`, `api.ts` (`updateProfile`, `deleteAccount`, `ProfileInput`).
- Docs: `docs/api.md` (PUT and DELETE bodies and behaviour), `docs/architecture.md` (status, Account module and dependency, the Redis index).

### Tests
- `apps/api/test/account.e2e-spec.ts` (supertest and socket.io-client, real PostgreSQL and Redis):
  - `001/A9`: "changes the display name and the default language"; "returns 400 for a language outside PL and EN and changes nothing" plus 4 more 400 cases; "returns 401 without a login cookie".
  - `001/A10`: "leaves no rows and no Redis keys of the user, closes the live session socket, and the old cookies return 401". It starts a session with messages and a requirement, has 2 login sessions and an open socket. It counts rows per table with a `Record<Prisma.ModelName, number>`, so a new Prisma model does not compile until the test counts it. It scans all Redis keys for the user, session and login session ids. Also "leaves no live state when a harness turn reads the session just before the delete".
  - `001/A16`: "returns 409 for the only admin and deletes nothing; after another user gets ADMIN it returns 204".
  - Index: "lists the login sessions of a user, and logout removes its own id", "adds a login session that is missing from the index on its next request", "drops ids of expired login sessions from the index at the next login".
- `apps/api/src/harness/harness.service.spec.ts`: "stop drops the answer of a running call and clears the thinking indicator (account delete)".
- `apps/web/src/App.test.tsx`: "changes the display name in the profile dialog opened from the initials", "deletes the account after confirmation and ends on the login page" (`001/A13` in tests).
- `apps/web/src/pages/ProfileDialog.test.tsx`: sends both fields, blank name error without a request, confirmation text and "Nie, wróć", 409 message, "Anuluj" and Escape.
- `apps/api/test/users.ts`: `registerUser` also returns `email`; `TEST_PASSWORD` is exported.

### Verification
- `pnpm --filter api test`: 48 of 48 passed (10 suites).
- `pnpm --filter api test:e2e` with `DATABASE_URL=.../productlab_t19`, `REDIS_URL=redis://localhost:6379/14`: 84 of 84 passed (8 suites), 3 runs in a row.
- `pnpm --filter api typecheck`: exit 0. `pnpm --filter api lint`: exit 0. `pnpm --filter api prisma:check`: "No difference detected." No schema change.
- `pnpm --filter web test`: 38 of 38 passed (5 files). `pnpm --filter web typecheck`: exit 0. `pnpm --filter web lint`: exit 0. `pnpm --filter web build`: built.
- Mutation checks, each made the named test fail: no live state cleanup (A10 Redis scan), no login session end (A10 socket wait), no only-admin check (A16), `IsString` instead of `IsIn` for the language (A9, 500 instead of 400), no queue cancel in `stop` (harness unit test), no SREM on logout (index test), 409 message mapping (ProfileDialog test). The 3 index and race tests failed before their fixes.
- Manual `001/A13`, Playwright against `node dist/main.js` (port 3019) and the Vite dev server (port 5119), run after the review fixes: register, initials "AN"; the dialog saves "Jan Kowalski" with English, the header shows "JK" and `me` returns the new values; a blank name shows the error under the field. With a started session open in a second tab, "Usuń konto" shows the confirmation, "Tak, usuń konto" ends on `/login`, and `me` returns 401. Afterwards PostgreSQL had no user and no session row, Redis had no `live-session:` key and no index key, and the api log had no error. At 360 px the dialog with the confirmation has no horizontal scroll.
- The UI prototype on claude.ai was not reachable. The spec has no artboard for the profile dialog; it uses the style of the login page. The author should look at it.
- `/code-review` (medium) found 8 issues. Fixed: live state rebuilt by a racing turn after the delete, login sessions from before the index, stale ids in the index, `touch` resetting the index of a deleted session, account code as a second module in `users/` (moved to `src/account/`). Not fixed: see open issues.

### Open issues
- If Redis fails after the PostgreSQL delete commits, the request returns 500 although the account is gone. The remaining login sessions then give 401 (the user does not exist) and expire within 7 days; live state expires within 2 days. Not handled; small.
- `PUT /api/users/me` in a request that races with a delete of the same account returns 500 (Prisma P2025). Not handled; very narrow.
- The A16 test demotes all other admins for its duration and gives them their role back at the end. A test in another suite that needs an admin at that moment could fail when suites run in parallel (T10, T17). If that happens, run that suite with `--runInBand` or move the admin tests into one suite.
- The other tab with the live session stays on `/sessions/:id` after its socket is closed; it goes to login at its next REST call. The session screen does not react to `io server disconnect` yet (T07 or later).
- Session delete from the history is T13 (spec 008/R3), not this ticket. `DELETE /api/sessions/:id` still allows only `CREATED`.
- No cache exists yet. When T21 adds per-user cache entries (progress, task lists with own status), account delete must delete them too (`001/R9`).

### For the next agents
- Every model added below `User` or `Session` (T08 `Observation`, T12 `Evaluation`, `CriterionScore`) must use `onDelete: Cascade` on its relation up the tree. `account.e2e-spec.ts` will not compile until the new model is added to `rowsLeft()`; count the rows by the ids collected in `ownedIds()`.
- New Redis keys that belong to a user or a session must be deleted in `AccountService.delete` (or contain no id, like `login-attempts:<ip>`). The A10 test scans all keys for user, session and login session ids in key names and in string and set values.
- T07 (timers, end): call `HarnessService.stop(sessionId)` or extend it when timers exist, so account delete also clears timers of the session. The live state rebuild in `SessionsService.liveState` now throws 404 when the session is gone.
- T17 (roles): `UsersService.delete` locks the user and all admins `ORDER BY id FOR UPDATE`. A role change should lock the same rows the same way, so the "at least one admin" rule holds under parallel requests.
- T22 (mobile): the profile dialog is checked at 360 px; the header initials button is 36 px.
- `/api/users/me` lives in `apps/api/src/account/account.controller.ts`. Admin endpoints under `/api/users` (T17) can get their own controller.
