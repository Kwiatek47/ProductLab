---
id: T28
title: API contract gaps and outdated architecture text
type: AFK
status: in-review
iteration: 2
wave: 7
group: W7-A
blocked_by: []
specs: ["005", "007"]
stories: []
integration: ""
---

# T28: API contract gaps and outdated architecture text

Gap ticket from the T25 contract check on 2026-11-25. Small code fixes and doc updates.

## Goal

Every input is validated and unknown fields are rejected (architecture.md, "Fixed rules"). `docs/api.md` and `docs/architecture.md` describe the code as it is.

## Scope

Code:
1. `session:start` with a payload that has fields gives `VALIDATION_FAILED`, the same rule as `session:end`.
2. `POST /api/auth/logout` and `POST /api/sessions/:id/evaluation` with a body that has fields give 400. Unknown query parameters on endpoints without a query DTO (`GET /api/progress`, `GET /api/sessions/:id`, `GET /api/sessions/:id/evaluation`, `GET /api/auth/me`, `GET /api/users/me` if it exists) give 400 in the common error format.
3. `voice:recording` is allowed only in `IN_PROGRESS`, else `INVALID_STATE`.

Docs (`docs/api.md`):
4. `session:status` also carries `IN_PROGRESS` after `session:start`.
5. Remove the `error` server event, or mark it as reserved: the server never sends it.
6. `UNAUTHORIZED` appears only as `connect_error` data.
7. `GET /api/tasks` page range: use the common 1 to 10000 in code, as the other lists.
8. Account delete names all live keys it removes.

Docs (`docs/architecture.md`):
9. Backend modules: `Account` module (account delete) and `Cache` module with their dependencies. Evaluation deletes cache entries.
10. The gateway writes messages and boards through Sessions and publishes `message:new` and `session:status` itself.
11. Redis: board save 30 seconds after the first unsaved change (not "every 30 seconds"); a 4th role, the login rate limit; live keys expire after 2 days.
12. Lifecycle: `ABANDONED` also after End on an empty session. Data model: `Requirement` belongs to `Session` and gets its phase when released.

## Out of scope

- New behaviour.

## Acceptance criteria

- [x] B1: e2e test: `session:start` with `{ x: 1 }` gives `VALIDATION_FAILED` and the session stays `CREATED`.
- [x] B2: e2e tests: logout and evaluation retry with an unknown body field give 400; `GET /api/progress?x=1` and `GET /api/sessions/:id?x=1` give 400 with one `details` entry.
- [x] B3: e2e test: `voice:recording` before `session:start` gives `INVALID_STATE`.
- [x] B4: e2e test: `GET /api/tasks?page=10001` gives 400.
- [x] B5: `docs/api.md` and `docs/architecture.md` have items 4 to 12; a reviewer finds no remaining difference from the T25 contract check list.

## Test boundaries

- e2e tests with real PostgreSQL and Redis, fake LLM and voice.

## Files and hotspots

- `apps/api/src/realtime/realtime.gateway.ts`, `apps/api/src/common/validation.ts` or a small query guard, the controllers named above, `docs/api.md`, `docs/architecture.md`. T29 adds tests in other e2e files and the jest config.

## Handoff

- Date: 2026-11-25
- Branch: ticket/T28-contract-gaps
- State: done and verified

### Behaviour
- `session:start` with a payload that has fields gives `VALIDATION_FAILED`; the session stays `CREATED` (same rule as `session:end`).
- `POST /api/auth/logout` and `POST /api/sessions/:id/evaluation` with a body field give 400, one `details` entry per field (`is not allowed`).
- A query parameter on `GET /api/progress`, `GET /api/auth/me`, `GET /api/sessions/:id`, `GET /api/sessions/:id/evaluation`, `POST /api/auth/logout` and `POST /api/sessions/:id/evaluation` gives 400 in the common error format. `GET /api/users/me` does not exist, so it got nothing.
- Follow-up from the coordinator: the same rule on the remaining endpoints that take no input. `DELETE /api/users/me` and `DELETE /api/tasks/:id` reject a body field and a query parameter; `GET /api/modes` and `GET /api/health` reject a query parameter. The Docker healthcheck (`docker-compose.yml`) and the CI `docker` job (`.github/workflows/ci-cd.yml`) call `/api/health` without a query, so they keep working.
- `voice:recording` is allowed only in `IN_PROGRESS`, else `INVALID_STATE` (005, 006/R5).
- `GET /api/tasks` (admin) accepts `page` 1 to 10000, like the other lists. Message: `must be a whole number from 1 to 10000`.

### Changed modules
- `apps/api/src/common/validation.ts`: new `NoInput('body' | 'query', ...)` method decorator. It adds a guard that rejects any field of the named request parts. A guard, not a pipe, because an unused handler parameter breaks lint.
- `apps/api/src/auth/auth.controller.ts`, `evaluation/evaluation.controller.ts`, `progress/progress.controller.ts`, `sessions/sessions.controller.ts`, `account/account.controller.ts`, `catalog/catalog.controller.ts`, `catalog/tasks-admin.controller.ts`, `health/health.controller.ts`: `@NoInput` on the endpoints above.
- `apps/api/src/realtime/realtime.gateway.ts`: `session:start` calls `validateNoPayload`; `voice:recording` checks the running state with `SessionsService.languageOfRunning`.
- `apps/api/src/catalog/tasks-admin.dto.ts`: `page` rule 1 to 10000.
- `docs/api.md`: items 4 to 8, plus the new no-input rule and the page range in "Common rules", `session:start` payload rule, `voice:recording` state rule.
- `docs/architecture.md`: items 9 to 12 (Cache module row, Account and gateway dependencies, event bus publishers, board save time, 2 day expiry of live keys, `ABANDONED` after End, `Requirement` belongs to `Session`). The 4th Redis role (login rate limit) was already there; the Redis client row now names it too.

### Tests
- New `apps/api/test/input-rules.e2e-spec.ts` (16 tests):
  - B1: `session:start with { x: 1 } gives VALIDATION_FAILED and the session stays CREATED`.
  - B2: `logout with an unknown body field gives 400 ...`, `evaluation retry with an unknown body field gives 400`, `GET %s with an unknown query parameter gives 400 with one details entry` for progress, auth/me, session details and evaluation. Plus a check that logout without a body and GET without a query still work.
  - B3: `voice:recording before session:start gives INVALID_STATE`.
  - B4: `GET /api/tasks?page=10001 gives 400, page=10000 is allowed`.
  - Follow-up: `GET %s with an unknown query parameter gives 400, without one 200` (modes, health), `DELETE /api/users/me with %s gives 400 and keeps the account` and `DELETE /api/tasks/:id with %s gives 400` (a body field and a query parameter each). They failed first with 200, 204 and 404.
- B5 is a document review: every item 4 to 12 of the ticket was checked against the code (event publishers, `forgetLiveStates`, `userCacheKeys`, TTLs in the live stores, the Prisma `Requirement` model).
- All new tests failed first for the right reason (204, 409, 200, 404 instead of 400; acknowledgement `ok` instead of the error code), then passed.

### Verification
- `pnpm --filter api test`: 24 suites, 217/217 passed (also after the follow-up).
- `pnpm --filter api typecheck`: exit 0.
- `pnpm --filter api lint`: exit 0.
- `pnpm --filter api test:e2e` on an own database `productlab_t28` and Redis db 8: 26 suites, 336/336 passed (after the follow-up).
- Web not changed. The web client sends no body on logout and retry, no payload on `session:start`, and no query on the affected GETs.

### Open issues
- None. The database `productlab_t28` used for the e2e run is still there.

### For the next agents
- Use `@NoInput('body')`, `@NoInput('query')` or both on any endpoint that takes no input. It runs after the global login guard, so a missing login still gives 401 first.
- T29 adds tests in other e2e files; this ticket only added `input-rules.e2e-spec.ts`.
