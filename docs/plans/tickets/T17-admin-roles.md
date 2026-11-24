---
id: T17
title: Admin - user roles
type: AFK
status: in-review
iteration: 2
wave: 3
group: W3-A
blocked_by: [T10]
specs: ["002"]
stories: ["002/US4"]
integration: ""
---

# T17: Admin - user roles

## Goal

An admin sees the users and changes the role of another user. No admin can remove their own admin role.

## Scope

- Spec requirements: `002/R8`.
- api: `GET /api/users` and `PUT /api/users/:id/role` for admins.
- web: users section of the admin panel with role switch, own switch disabled, and the user count in the panel header.

## Out of scope

- Admin view of sessions (dropped by the author).

## Acceptance criteria

- [x] `002/A8`: Admin changes another user's role (200); own role gives 409; `USER` gets 403.
- [x] `002/A13`: Manual: role change in the users section; own switch disabled.

## Test boundaries

- Endpoints through supertest with real PostgreSQL.

## Files and hotspots

- `apps/api/src/users`, admin page in `apps/web`.

## Handoff

- Date: 2026-11-24
- Branch: ticket/T17-admin-roles
- State: done and verified

### Behaviour
- `GET /api/users` (admin): paginated `{ items, total, page, limit }`, oldest user first, `page` 1 to 10000, `limit` 1 to 100 (default 20). Item: `{ id, email, displayName, role, createdAt, sessionCount }`. No session content (`002/R8`).
- `PUT /api/users/:id/role` (admin) with `{ role }` (`USER` or `ADMIN`) sets the role of another user and returns the item (200). Own id: 409 `An admin cannot change their own role`. Unknown id: 404 `User not found`. Bad role, no role or an unknown field: 400 with one `details` entry (`002/R8`).
- A `USER` gets 403 `Role ADMIN required` on both endpoints, before the body and the user are checked. Without login: 401.
- At least one admin: the change locks the target, the admin and all admins `ORDER BY id FOR UPDATE` (the same rows and order as `UsersService.delete`) and reads the admin's role again under the lock. Two admins who take the role from each other at the same time: one gets 200, the other 403.
- A role change works from the next request of that user (the role is read from the database on each request). The login session stays.
- web: admin panel header shows "Użytkownicy: N" next to "Aktywne zadania". Section "Użytkownicy" after the task catalog: initials, name, email, "Sesje: N", switch "USER" / "ADMIN" (`aria-pressed`), pages of 20. Own switch is disabled with the note "Nie możesz zmienić własnej roli.". All switches are disabled while a change is sent. A failed change shows "Nie udało się zmienić roli. Odśwież stronę i spróbuj ponownie." and keeps the old role. A failed load shows "Nie udało się wczytać użytkowników. Odśwież stronę.".

### Changed modules
- `apps/api/src/users/users-admin.controller.ts` (new): `GET /api/users`, `PUT /api/users/:id/role`, with `@UseGuards(RolesGuard)` and `@Roles('ADMIN')`. Registered in `users.module.ts`.
- `apps/api/src/users/users-admin.dto.ts` (new): `ChangeRoleDto`. The list query reuses `PageQuery`.
- `apps/api/src/users/users.service.ts`: `list(query)`, `changeRole(adminId, id, role)`, `AdminUserView`.
- `apps/api/jest.e2e.config.js`: `maxWorkers: 1`. Integration suites now run one at a time (see "Open issues").
- `apps/web/src/admin/UsersSection.tsx` (new): the users section. `apps/web/src/pages/AdminPage.tsx`: user count and the section. `apps/web/src/api.ts`: `AdminUser`, `api.adminUsers`, `api.changeRole`.
- Docs: `docs/api.md` (admin users contract), `docs/architecture.md` (status line, e2e suites one at a time).

### Tests
- `apps/api/test/admin-users.e2e-spec.ts` (supertest, real PostgreSQL and Redis):
  - `002/A8`: "lets an admin give another user the ADMIN role and take it back (200)", "returns 409 when an admin changes their own role, and keeps the role", "returns 403 for a USER, before the body and the user are checked, and changes nothing", "returns 403 for a USER and 401 without login" (GET).
  - Also: "lets only one of two admins who take the role from each other at the same time succeed" (5 rounds), "returns 400 for an unknown role / no role / an unknown field", "returns 404 for an unknown user", "returns 401 without login", list content and order, paging, 400 for bad query parameters.
  - The suite deletes its own users in `afterAll`. It changes the roles of its own users only.
- `apps/web/src/pages/AdminPage.test.tsx`, "AdminPage users" (`002/A13` in tests): count and items, own switch disabled, change with the switch, no request for the pressed role, all switches disabled while sending, error keeps the old role, pages of 20, load error. The fake api now serves `/api/users`.
- `apps/web/src/App.test.tsx`: the admin route tests stub `GET /api/users`; the USER test checks that `/api/users` is not called.

### Verification
- `pnpm --filter api test`: 48 of 48 passed. `typecheck`, `lint`: exit 0. `prisma:check`: "No difference detected." No schema change.
- `pnpm --filter api test:e2e` (`productlab_t17`, Redis index 12): before `maxWorkers: 1`, 14 of 15 parallel runs passed 145 of 145; 1 run failed T10's "archives the task (204) ..." once (not reproduced). After `maxWorkers: 1`: 145 of 145 in 3 of 3 runs (about 15 s instead of 8 s).
- `pnpm --filter web test`: 97 of 97 passed (10 files). `typecheck`, `lint`: exit 0. `build`: built.
- Mutation checks, each failed the named tests: no own-id check (409 test), no 404 check (404 test), `@Roles('ADMIN', 'USER')` (both 403 tests), no re-read of the admin role under the lock (mutual demotion test), own switch enabled (own switch test), request for the pressed role (no-request test), no `onTotal` (count tests).
- Manual `002/A13`, Playwright against `node dist/main.js` (port 3017) and Vite (port 5117): admin "Ewa Admin" sees "Aktywne zadania: 6 | Użytkownicy: 1194" (1194 rows in the database). Own switch: both buttons disabled, ADMIN pressed, the note visible. Clicking ADMIN for "Jan Kowalski" set his role to ADMIN in the database; Jan then opened `/admin`. Clicking USER set it back; Jan opening `/admin` landed on `/`, and his `GET /api/users` returned 403. `PUT` on the own id returned 409 with the message above. At 360 px: no horizontal scroll; the first check cut names to 3 letters, so on phones the count and the switch now go under the name; the second check showed full names.
- The UI prototype on claude.ai was not reachable. The section follows the spec text for artboard "4. Panel admina", not the artboard. The author should compare them.
- `/code-review` (medium): 1 important, 4 nits. Fixed: suites interfering through admin roles (`maxWorkers: 1`), clicks on other switches lost while a change was sent, page label after a failed page load. Not fixed: see "Open issues".

### Open issues
- `maxWorkers: 1` is a test configuration change for all integration suites (CI included). T19's A16 test sets every admin to USER for a moment, and T10 and T17 create admins; in parallel they can fail each other. The author may prefer another fix.
- No search in the users section. The spec lists none. With many users (the test database has 1194) an admin must page through 20 at a time. The author decides if search is needed.
- A failed change shows one generic message for every status (403 after losing the role, 404 for a deleted user). The message tells the admin to refresh.
- An admin who loses the role between the guard and the change, and sends their own id, gets 409 instead of 403. Very narrow; kept.
- `ADMIN_EMAIL` (T10): the seed gives that user ADMIN again at every `api` start, so demoting them in the panel lasts only until the next restart.

### For the next agents
- `UsersService.changeRole` and `UsersService.delete` lock the same rows in the same order. Keep that for any new code that changes roles or deletes users.
- `AdminUserView` and `GET /api/users` hold no session data. T21 (cache) does not cache this list; if it does, a role change, register and account delete must delete the entry.
- web: `UsersSection` (`apps/web/src/admin/UsersSection.tsx`) is a list of `li` items, not a table, so it stacks on phones (T22).
- e2e: suites run one at a time now. Still create and delete only your own users and data.
