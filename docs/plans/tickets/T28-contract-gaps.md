---
id: T28
title: API contract gaps and outdated architecture text
type: AFK
status: todo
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

- [ ] B1: e2e test: `session:start` with `{ x: 1 }` gives `VALIDATION_FAILED` and the session stays `CREATED`.
- [ ] B2: e2e tests: logout and evaluation retry with an unknown body field give 400; `GET /api/progress?x=1` and `GET /api/sessions/:id?x=1` give 400 with one `details` entry.
- [ ] B3: e2e test: `voice:recording` before `session:start` gives `INVALID_STATE`.
- [ ] B4: e2e test: `GET /api/tasks?page=10001` gives 400.
- [ ] B5: `docs/api.md` and `docs/architecture.md` have items 4 to 12; a reviewer finds no remaining difference from the T25 contract check list.

## Test boundaries

- e2e tests with real PostgreSQL and Redis, fake LLM and voice.

## Files and hotspots

- `apps/api/src/realtime/realtime.gateway.ts`, `apps/api/src/common/validation.ts` or a small query guard, the controllers named above, `docs/api.md`, `docs/architecture.md`. T29 adds tests in other e2e files and the jest config.

## Handoff

Filled by `/handoff` when the ticket is done.
