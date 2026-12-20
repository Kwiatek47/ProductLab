# ProductLab: API

Initial contracts for REST and WebSocket. Status on 2026-11-24: draft. Implemented so far: health, register, login, logout, `me`, `PUT /api/users/me`, `DELETE /api/users/me`, `GET /api/users`, `PUT /api/users/:id/role`, `GET /api/modes`, `GET /api/tasks/available`, `GET|POST /api/tasks`, `PUT|DELETE /api/tasks/:id`, `POST /api/sessions`, `GET /api/sessions`, `GET /api/sessions/:id`, `DELETE /api/sessions/:id`, `GET /api/sessions/:id/evaluation`, `POST /api/sessions/:id/evaluation`, `GET /api/progress`, and the WebSocket events `session:join`, `session:start`, `message:send`, `board:update`, `session:end`, `voice:send`, `voice:output`, `voice:recording` and `phase:respond` with `message:new`, `agent:thinking`, `agent:audio`, `timer:warning`, `session:status`, `requirement:new`, `observation:new`, `phase:proposed` and `phase:changed`. A spec in [specs/](specs/README.md) may refine a contract. When it does, update this file in the same change.

REST handles resources. WebSocket handles only the live session.

## Common rules

- All REST paths start with `/api`. Bodies are JSON.
- After login the browser gets a cookie with `httpOnly`, `Secure` and `SameSite=Lax`. JavaScript cannot read it.
- Every input is validated before any action. Fields that are not in the contract are rejected.
- Every error has the same format:

```json
{
  "statusCode": 400,
  "error": "Bad Request",
  "message": "Validation failed",
  "details": [{ "field": "email", "message": "must be an email" }]
}
```

- Lists are paginated with `?page=1&limit=20`. The response is `{ items, total, page, limit }`. `page` is 1 to 10000 in every list.
- Unknown fields are rejected with 400 and one `details` entry per field (message `is not allowed`). This also applies to endpoints that take no body or no query: a body field on `POST /api/auth/logout`, `POST /api/sessions/:id/evaluation`, `DELETE /api/users/me` or `DELETE /api/tasks/:id`, and a query parameter on `POST /api/auth/logout`, `GET /api/auth/me`, `DELETE /api/users/me`, `GET /api/modes`, `DELETE /api/tasks/:id`, `GET /api/progress`, `GET /api/sessions/:id`, `GET /api/sessions/:id/evaluation`, `POST /api/sessions/:id/evaluation` or `GET /api/health`.

## REST API

### Health

| Method | Path | What it does | Codes |
|---|---|---|---|
| GET | `/api/health` | Checks PostgreSQL and Redis. No login needed. Used by Docker and CI. | 200, 503 |

Response 200: `{ "status": "ok", "database": "up", "redis": "up" }`. Response 503 uses the common error format. The message names the dependency that is down, for example `"database: down, redis: up"`.

### Account

| Method | Path | What it does | Codes |
|---|---|---|---|
| POST | `/api/auth/register` | Register: email, password, display name | 201, 400, 409 email taken |
| POST | `/api/auth/login` | Log in, set the cookie | 200, 400, 401 wrong credentials, 429 more than 5 attempts per minute from one IP |
| POST | `/api/auth/logout` | Log out, delete the login session | 204 |
| GET | `/api/auth/me` | Current user | 200, 401 |
| PUT | `/api/users/me` | Update profile: display name, default conversation language | 200, 400, 401 |
| DELETE | `/api/users/me` | Delete the account and all its data | 204, 401, 409 the only admin |
| GET | `/api/users` | User list for the admin: id, display name, email, role, created date, number of sessions | 200, 401, 403 |
| PUT | `/api/users/:id/role` | Change the role of another user: `role` (`USER` or `ADMIN`) | 200, 400, 401, 403, 404, 409 own role |

`/api/users` and `/api/users/:id/role` need the `ADMIN` role. An admin cannot change their own role, so the app always keeps at least one admin.

Admin users (spec 002/R8):
- A logged-in user without the `ADMIN` role gets 403 with message `Role ADMIN required`. The role check runs before the body is validated and before the user is looked up.
- Admin user item: `{ id, email, displayName, role, createdAt, sessionCount }`. It has no session content: an admin does not see other users' sessions.
- `GET /api/users` query: `page` (1 to 10000, default 1), `limit` (1 to 100, default 20). Response: `{ items, total, page, limit }`, oldest user first. Another query parameter gives 400 with one `details` entry per bad field.
- `PUT /api/users/:id/role` body: `{ role }`, `USER` or `ADMIN`; another value gives 400 with the message `must be USER or ADMIN`. Response 200: the admin user item. Setting the role the user already has is allowed and gives 200.
- The admin's own id gives 409 with message `An admin cannot change their own role` for any valid body. An unknown id gives 404 with message `User not found`.
- The change locks the target user, the admin and all admins in the same order as `DELETE /api/users/me`, and reads the admin's role again under the lock. Two admins who take the role from each other at the same time: one gets 200, the other 403. So the app always keeps at least one admin.
- A role change works from the next request of that user. The login session stays.

Login cookie (spec 001/R4):
- Name `productlab_session`. The value is only the login session id. Flags: `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`, `Max-Age=604800` (7 days).
- Register and login set it. Every authenticated request sends it again with a new `Max-Age`, because the login session is extended to 7 days. Logout clears it with `Max-Age=0`.
- Register or login with the cookie of an existing login session deletes that login session first.

Bodies:
- `POST /api/auth/register` takes `{ email, password, displayName }`. Email is a valid email, stored in lower case. Password has 8 to 72 characters. Display name has 1 to 40 characters and is not only spaces.
- `POST /api/auth/login` takes `{ email, password }`.
- `PUT /api/users/me` takes `{ displayName, defaultLanguage }` (spec 001/R8). Both fields are required. Display name has the register rules. `defaultLanguage` is `PL` or `EN`; another value gives 400 with the message `must be PL or EN`. The response 200 is the user, as in `GET /api/auth/me`.
- `DELETE /api/users/me` (spec 001/R9, R12) deletes the user and, in cascade, all their sessions and everything below them. Then it stops their live sessions, deletes their live keys in Redis (`live-session:<id>`, `live-session:<id>:voice-output`, `live-session:<id>:phase-proposal`, `live-session:<id>:next-proposal-at`, `live-board:<id>` and `live-session-topics:<id>`), deletes their cache entries (`cache:progress:<userId>`, `cache:available-tasks:<userId>`) and the admin task lists, and ends all their login sessions, which closes their WebSocket connections (`disconnect` with `io server disconnect`). The response 204 clears the cookie with `Max-Age=0`. The only user with the role `ADMIN` gets 409 with message `The only admin cannot delete the account`, and nothing is deleted.
- Register (201), login (200) and `GET /api/auth/me` (200) return the user: `{ id, email, displayName, role, defaultLanguage }`. `role` is `USER` or `ADMIN`, `defaultLanguage` is `PL` or `EN`.
- Login with a wrong email or a wrong password returns the same 401: message `Wrong email or password`.
- A protected endpoint without a valid login session returns 401 with message `Login required`.
- Register with a taken email returns 409 with message `Email is already taken`.
- Login allows 5 attempts per minute per client IP (spec 001/R10). The minute is a sliding window: an attempt is refused when the same IP made 5 allowed attempts in the last 60 seconds. Every attempt counts, also a successful one or one that fails validation. A body that is not valid JSON is rejected with 400 before the count; it cannot test a password. A refused attempt does not count. The 6th attempt returns 429 with message `Too many login attempts` and sets no cookie.
- The client IP is the last address in `X-Forwarded-For`, which nginx in `web` appends (Express `trust proxy` is 1). Addresses the client put in the header itself are ignored. Without the header, the IP is the address of the connection.
- A 400 has one `details` entry per bad field. An unknown field has the message `is not allowed`.

### Catalog

| Method | Path | What it does | Codes |
|---|---|---|---|
| GET | `/api/modes` | Modes with phases and levels, for the session form. No login needed. | 200 |
| GET | `/api/tasks/available` | Active tasks for the logged-in user, filters `mode`, `level`, `status` (`NEW`, `TRIED`, `SOLVED`). Each item: id, number, title, text, modes, level, own status, best score. No hidden notes. | 200, 400, 401 |
| GET | `/api/tasks` | Task list, filters `mode`, `level`, `archived` | 200, 401, 403 |
| POST | `/api/tasks` | Create a task | 201, 400, 401, 403 |
| PUT | `/api/tasks/:id` | Update a task | 200, 400, 401, 403, 404 |
| DELETE | `/api/tasks/:id` | Archive a task. It is not deleted. | 204, 401, 403, 404 |

`GET /api/modes` returns (spec 002/R2):

```json
{
  "definitionVersion": "2026-11-24.2",
  "modes": [
    {
      "key": "SYSTEM_DESIGN",
      "name": "System Design",
      "phases": [{ "key": "system_design", "name": "Projekt systemu", "timeLimitSeconds": 900 }],
      "totalSeconds": 900
    }
  ],
  "levels": ["JUNIOR", "MID", "SENIOR"]
}
```

`GET /api/tasks/available` (spec 002/R5):
- Query: `mode` (a mode key), `level`, `status` (`NEW`, `TRIED` or `SOLVED`), `page` (1 to 10000, default 1), `limit` (1 to 100, default 20). All optional. An unknown value or field gives 400 with one `details` entry per bad field.
- Response 200: `{ items, total, page, limit }`, ordered by task number. Item: `{ id, number, title, text, modes, level, status, bestScore }`.
- `status` is the user's own status: `NEW` (no session on the task), `TRIED` (sessions, none `COMPLETED`), `SOLVED` (at least one `COMPLETED`). `bestScore` is the highest overall score of the user's results on the task, or null when the user has no result on it.
- Archived tasks are not listed. Hidden notes are never in the response.

Catalog cache (spec 002/R9). Every entry lives in Redis for at most 10 minutes:
- `GET /api/modes`: key `cache:modes:<definitionVersion>`. The modes come from code, so only a new definition version changes them.
- `GET /api/tasks/available`: one entry per user (`cache:available-tasks:<userId>`) with all active tasks, the own status and the best score. Filters and pages apply to this list. A task create, edit, archive or restore deletes the entries of all users. A new result, a new session, a session delete and an account delete of the user delete that user's entry.
- `GET /api/tasks` (admin): one entry per query (`cache:admin-tasks:<query fields>`, with `mode`, `level`, `archived`, `search`, `page` and `limit`). A task create, edit, archive or restore, a new session, a session delete, a new result and an account delete delete all these entries, because they change the tasks, `sessionCount` or `averageScore`.
- The api start deletes the task list entries and the progress entries, because the seed runs before the start and may add tasks.

All `/api/tasks` operations except `GET /api/tasks/available` need the `ADMIN` role. A regular user picks a task from `GET /api/tasks/available`, or lets the system pick one when it creates a session.

Admin task catalog (spec 002/R3, R6, R7):
- A logged-in user without the `ADMIN` role gets 403 with message `Role ADMIN required`. The role check runs before the body is validated and before the task is looked up.
- Admin task item: `{ id, number, title, text, modes, level, expectedTopics, plannedRequirements, archived, createdAt, updatedAt, sessionCount, averageScore }`. `averageScore` is the average overall score of all results on the task (all users), rounded to an integer, or null when the task has no result. Sessions without a result do not count.
- `GET /api/tasks` query: `mode` (a mode key), `level`, `archived` (`true` or `false`; without it the list has both), `search` (part of the title, any letter case, up to 120 characters), `page` (1 to 10000, default 1), `limit` (1 to 100, default 20). Response: `{ items, total, page, limit }`, items ordered by `number`. An unknown query parameter gives 400.
- `POST /api/tasks` body: `{ title, text, modes, level, expectedTopics, plannedRequirements }`. `title` has 3 to 120 characters, `text` 10 to 2000, neither only spaces. `modes` has 1 or more different mode keys from `GET /api/modes`. `expectedTopics` has 1 to 10 items of 1 to 100 characters. `plannedRequirements` has 3 to 4 items of 10 to 300 characters. Response 201: the admin task item.
- `PUT /api/tasks/:id` body: any of the `POST` fields with the same rules, plus `archived` (boolean). A field that is sent must be valid; `null` is not allowed. `{ "archived": false }` restores an archived task. Response 200: the admin task item.
- `DELETE /api/tasks/:id` sets `archived` to true. The task stays in the database, and old sessions keep it. An archived task is never drawn for a session and is not in `GET /api/tasks/available`.
- A 400 has one `details` entry per bad field. Unknown task id: 404 with message `Task not found`.
- The first admin: the seed gives the `ADMIN` role to the registered user whose email is in the environment variable `ADMIN_EMAIL` (spec 002/R10). No endpoint does this. Docker runs the seed at every `api` start, so it gives the role again after each restart while `ADMIN_EMAIL` is set. Remove the variable once the first admin exists.

### Sessions and results

| Method | Path | What it does | Codes |
|---|---|---|---|
| POST | `/api/sessions` | Create a session: mode, level, language, live notes on or off, optional `taskId`. Without `taskId` the system picks a random task. | 201, 400 task does not support the mode, 401, 404 task not found or archived, 409 active session exists |
| GET | `/api/sessions` | Own session history, filter `status` | 200, 400, 401 |
| GET | `/api/sessions/:id` | Details: task, phases, boards, conversation, requirements, live notes | 200, 401, 404 |
| DELETE | `/api/sessions/:id` | Delete a session from the history | 204, 401, 404, 409 session in progress |
| GET | `/api/sessions/:id/evaluation` | Session result | 200, 401, 404 no result |
| POST | `/api/sessions/:id/evaluation` | Retry a failed evaluation | 202, 401, 404, 409 wrong status |
| GET | `/api/progress` | Progress statistics of the current user | 200, 401 |

A session of another user returns 404, not 403. Nobody can check whether a session id exists.

`POST /api/sessions` (spec 003):
- Body: `{ mode, level, language?, liveNotes?, taskId? }`. `mode` is a mode key from `GET /api/modes`, `level` is `JUNIOR`, `MID` or `SENIOR`, `language` is `PL` or `EN` (default: the user's `defaultLanguage`), `liveNotes` is a boolean (default `true`). `taskId` is the id (a UUID) of a task from `GET /api/tasks/available`.
- With `taskId` (spec 003/R2): the task must be active (else 404 `Task not found`) and support the mode (else 400 `The task does not support this mode`). The session level is the task level; the `level` in the body is still required but not used. A `taskId` that is not a UUID gives 400 with a `details` entry.
- Response 201, the session summary: `{ id, status, mode, level, language, liveNotes, definitionVersion, createdAt, task: { id, number, title, text }, phases: [{ id, order, key, name, timeLimitSeconds, status }], totalSeconds }`. The task never has hidden notes. Phase `status` is `PENDING`, `ACTIVE` or `DONE`.
- 409 when the user has a `CREATED` or `IN_PROGRESS` session. The error body adds `activeSessionId`. This check comes before the task check.
- 404 with message `no task` when no active task matches the mode and level.
- The new session gets 1 or 2 of the task's planned requirements, picked at random and not released yet (spec 003/R4). The response does not show them.

`GET /api/sessions` (spec 008/R1; the home page uses `?status=CREATED,IN_PROGRESS` for the active session banner, spec 003/R5):
- Query: `status` (optional, comma-separated list of session statuses), `page` (1 to 10000, default 1), `limit` (1 to 100, default 20). An unknown status gives 400.
- Response 200: `{ items, total, page, limit }`, newest first. Item: `{ id, status, mode, level, language, createdAt, task: { id, number, title }, overallScore }`. `overallScore` is the score of the result (0 to 100), or null when the session has no result.

`GET /api/sessions/:id` (spec 008/R2):
- Response 200: the full session state as in the `session:join` acknowledgement (see "Full session state"), without `agentThinking`, `pendingPhaseProposal`, `voiceOutput` and `voiceAvailable`. So it has the session summary, `startedAt`, `deadlineAt`, `endedAt`, the phases with their boards, `messages`, the released `requirements` and the live notes (`observations`), all oldest first.
- The task never has hidden notes. Planned requirements that were not released are not in the response.
- Any status works. The result is in `GET /api/sessions/:id/evaluation`.
- Another user's session or an unknown id: 404 with message `Session not found`.

`DELETE /api/sessions/:id` (spec 003/R7 "Wróć" in the brief, spec 008/R3 the delete from the history):
- Deletes an own session with its phases, messages, requirements, live notes and result. Response 204.
- Any status except `IN_PROGRESS` can be deleted. `IN_PROGRESS` gives 409 with message `A session in progress cannot be deleted`.
- Optional query `status=CREATED`: delete only while the session is still `CREATED`, else 409 with message `The session is not CREATED`. "Wróć" in the brief sends it, so a brief left open in another tab never deletes a session that started or ended. Another value or another query field gives 400.
- An evaluation that runs for a deleted `EVALUATING` session stores no result and sends no `session:status`.
- The delete also removes the session's live state keys in Redis, if any are left, and the user's progress cache entry (spec 008/R5).
- Another user's session or an unknown id: 404 with message `Session not found`.

`GET /api/sessions/:id/evaluation` (spec 007/R7):
- Response 200 for an own `COMPLETED` session:

```json
{
  "sessionId": "…",
  "overallScore": 66,
  "strengths": ["…", "…", "…"],
  "improvements": ["…", "…", "…"],
  "createdAt": "2026-11-24T10:16:00.000Z",
  "phases": [
    {
      "key": "system_design",
      "name": "Projekt systemu",
      "criteria": [{ "key": "scaling", "name": "Skalowanie", "score": 3, "justification": "…" }]
    }
  ]
}
```

- `overallScore` is from 0 to 100, calculated by code: `round((s - 1) / 4 * 100)`, where `s` is the average of the criterion scores (spec 007/R4). Each `score` is an integer from 1 to 5. `strengths` and `improvements` have exactly 3 texts. The texts are in the session language. The criterion `name` is the Polish name stored with the result.
- `phases` groups the criteria by phase, in the order of the session phases. Only phases that ran have criteria.
- Any other status, another user's session or an unknown id: 404 with message `Evaluation not found`.

`POST /api/sessions/:id/evaluation` (spec 007/R8):
- Retries the evaluation of an own `EVALUATION_FAILED` session. No body. The status becomes `EVALUATING`, the server sends `session:status` `EVALUATING`, and a new evaluation runs in the background as described in "Evaluation". Response 202 with an empty body.
- The status changes in one statement, so of two retries at the same time (a double click, two tabs) only one gets 202 and only one evaluation runs.
- A retry while the API shuts down leaves the session `EVALUATING`; it is evaluated at the next start, like any evaluation that a shutdown stopped.
- Any other status: 409 with message `Only a failed evaluation can be retried`.
- Another user's session or an unknown id: 404 with message `Session not found`.

`GET /api/progress` (spec 008/R4, R5):
- Response 200, the statistics of the current user:

```json
{
  "sessions": 3,
  "averageScore": 65,
  "scoreChange": 8,
  "solvedTasks": 2,
  "activeTasks": 6,
  "criteria": [
    {
      "key": "scaling",
      "name": "Skalowanie",
      "scores": [{ "sessionId": "…", "date": "2026-11-20T10:00:00.000Z", "score": 3 }]
    }
  ]
}
```

- `sessions` counts the user's `COMPLETED` sessions, that is the sessions with a result. Other statuses do not count.
- `averageScore` is the average overall score of these results, rounded to an integer. `scoreChange` is the last overall score minus the first one, by result date. Both are null when the user has no result.
- `solvedTasks` counts active (not archived) tasks with at least one `COMPLETED` session of the user, the same rule as the own status `SOLVED`. `activeTasks` counts all active tasks.
- `criteria` has one item per criterion key that appears in the results, in the order the criteria first appear. `scores` are in result date order; `date` is the result date. A criterion that a session did not score has no entry for that session. `name` is the newest stored Polish name.
- The response is cached per user in Redis (key `cache:progress:<userId>`) for at most 10 minutes. A new result of the user, a session delete and an account delete remove the entry. A task create, edit, archive or restore removes the entries of all users, because `activeTasks` and `solvedTasks` can change.

Evaluation (spec 007/R1 to R6, R9, R10):
- After `session:status` `EVALUATING`, the server evaluates the session in the background. On success it stores the result, sets `COMPLETED` and sends `session:status` `COMPLETED`. When the evaluator gives two invalid answers (or two calls fail, or an unexpected error happens), it sets `EVALUATION_FAILED` and sends `session:status` `EVALUATION_FAILED`. The conversation and the boards stay.
- An `ABANDONED` session is never evaluated. A session in `EVALUATING` when the API starts is evaluated again. An API shutdown stops a running evaluation; the session stays `EVALUATING` until the next start.

### HTTP codes

| Code | When |
|---|---|
| 200 OK | Successful read or update |
| 201 Created | Resource created |
| 202 Accepted | Work accepted to run in the background |
| 204 No Content | Successful delete or logout |
| 400 Bad Request | Invalid input |
| 401 Unauthorized | Not logged in |
| 403 Forbidden | Missing permission, for example no `ADMIN` role |
| 404 Not Found | Resource does not exist or belongs to another user |
| 409 Conflict | State conflict: email taken, second active session, deleting a session in progress |
| 429 Too Many Requests | Rate limit exceeded, for example on login |
| 500 Internal Server Error | Unexpected server error |

## WebSocket API

Library: Socket.IO. NestJS supports it directly. Reconnection and delivery acknowledgements are built in.

- The connection uses the same login cookie as REST. There is no separate login. Without a valid login session the server refuses the handshake: the client gets `connect_error` with `data: { code: "UNAUTHORIZED", message: "Login required" }`. If the login check itself fails (for example Redis is down), the client gets `connect_error` with `data: { code: "INTERNAL_ERROR", message: "Internal server error" }`. The server logs the cause.
- Logout, or a new login with the same cookie, closes the open connections of that login session. The client gets `disconnect` with the reason `io server disconnect`.
- Every client event gets an acknowledgement: `{ ok: true, data? }` or `{ ok: false, error: { code, message } }`.
- Payloads are validated with the same rules as REST.

### Client to server

| Event | Payload | What it does |
|---|---|---|
| `session:join` | `{ sessionId }` | Joins the session. The acknowledgement data is the full state. Also used to resume after a page refresh or a reconnect. |
| `session:start` | none (a payload with fields gives `VALIDATION_FAILED`) | Starts the conversation. Only allowed in status `CREATED`. The acknowledgement data is the full state after the start. The server also sends `session:status` `IN_PROGRESS` to every connection of the session. |
| `board:update` | `{ phaseId, version, nodes, edges }` | Full board state of the current phase, sent 0.5 seconds after the last change. Only the next version is accepted. The acknowledgement data is `{ phaseId, version }`. |
| `message:send` | `{ text }` (1 to 2000 characters, not only spaces) | Text message. Only allowed in `IN_PROGRESS`. The acknowledgement data is the stored message, the same as in `message:new`. |
| `voice:send` | `{ audio, mimeType, durationMs }` | Recording from the talk button. The server converts it to text. See "Voice". |
| `voice:output` | `{ enabled }` (true or false) | Speaker switch: turns the agent voice on or off for this session. On by default. When off, the server sends no `agent:audio`. The acknowledgement data is `{ enabled }`. |
| `voice:recording` | `{ active }` (true or false) | The user pressed (`true`) or released without sending (`false`) the talk button. While the user records, the agent takes no own-initiative turn. Only allowed in `IN_PROGRESS`, else `INVALID_STATE`. |
| `phase:respond` | `{ accept }` (true or false) | Answer to the waiting phase change proposal. Only allowed in `IN_PROGRESS` with a waiting proposal, else `INVALID_STATE`. The acknowledgement data is the full state after the answer. See "Phases". |
| `session:end` | none (a payload with fields gives `VALIDATION_FAILED`) | The user ends the session. Only allowed in `IN_PROGRESS`. The acknowledgement data is the full state after the end: status `EVALUATING`, or `ABANDONED` when the session has no user message and no board element. |

The server detects silence and timers itself. The client does not send them.

`session:start`, `message:send`, `board:update`, `session:end`, `phase:respond` and the `voice:*` events need an earlier `session:join` on the same connection, else `INVALID_STATE`.

The session ends on `session:end` or when `deadlineAt` passes (spec 005/R15 to R17). The live boards are saved to PostgreSQL first. Both send `session:status` to every connection of the session. A running agent answer is then dropped.

`board:update` (spec 004):
- A node is `{ id, type, position: { x, y }, data }`. `type` is an element type of the phase palette (product.md, "Boards"). For every type except `screen`, `data` is `{ text }`. For `screen` (UI phase), `data` is `{ title, blocks }`, where `blocks` is an ordered list of `{ kind, text }` and `kind` is `map`, `legend`, `button`, `text` or `list`. A card with `title` or `blocks`, or a screen with `text`, gives `VALIDATION_FAILED`. An edge is `{ id, source, target, label? }`. Other fields are rejected.
- Limits: at most 100 nodes and 200 edges, at most 8 blocks per screen, ids of 1 to 100 characters, `text`, `title` and `label` of at most 200 characters, `version` an integer from 1. Node ids and edge ids are unique, and an edge joins two nodes of the board. A broken rule gives `VALIDATION_FAILED` and the board does not change.
- The server accepts only the stored version plus 1. Any other version gives `STALE_BOARD_VERSION`; the client then joins again and takes the board from the state.
- Only the current phase of an `IN_PROGRESS` session can change. Otherwise the answer is `INVALID_STATE`.
- The server keeps the board in Redis and saves it to PostgreSQL 30 seconds after the first unsaved change. A change that is more than a move makes the agent take a turn 10 seconds after the last change (spec 005/R7). The server does not send the board to other connections.

Voice (spec 006):
- `voice:send`: `audio` is binary (an `ArrayBuffer` from the browser) of 1 to 2,000,000 bytes. `mimeType` is `audio/webm`, `audio/ogg`, `audio/mp4`, `audio/mpeg` or `audio/wav`, optionally with parameters such as `;codecs=opus`. `durationMs` is the recording length, an integer from 1 to 60000. Anything else gives `VALIDATION_FAILED`. The server cannot measure the audio length itself, so it trusts `durationMs` and limits the size.
- `voice:send` is allowed only in `IN_PROGRESS` and not while the agent thinks (`INVALID_STATE`). The one exception: a recording that this connection announced with `voice:recording` before the agent began to think is accepted, so the user does not lose a long answer. When speech to text fails or finds no words, the error is `VOICE_FAILED` and no message is stored. Otherwise the acknowledgement data is the stored message with `source: VOICE`, the same as in `message:new`, and the agent takes a turn.
- `voice:send` also ends the recording started by `voice:recording`. A closed connection ends it too. The server ignores a recording flag older than 65 seconds.
- The server never stores or logs the audio. Only the text is stored.
- While the user records, the harness starts no own turn (for example after a board change; the board change is tried again later). An own turn that was already running is dropped when it ends during a recording, unless it gives a new requirement: then its text is sent, without audio.
- Without an ElevenLabs key on the server, `voiceAvailable` in the full state is `false`, `voice:send` gives `VOICE_FAILED` with message `Voice is not configured on the server`, and no `agent:audio` is sent.
- `voice:output` is allowed only in `IN_PROGRESS`. The value lives in the live session state in Redis (key `live-session:<id>:voice-output`), so a new `session:join` returns it. A new session starts with the voice on. The session end and account delete remove the key.

Phases (spec 005/R7, R13, R14):
- A mode with more than one phase (Product Decomposition) moves through its phases in order. The last phase never gets a proposal.
- The server proposes the next phase in the first agent turn after the phase time is up (the phase timer starts such a turn), or when the interviewer sets `requestPhaseChange`. It stores the proposal and sends `phase:proposed` after the agent message. Only one proposal waits at a time.
- `phase:respond` with `accept: true` saves the live boards to PostgreSQL, ends the phase (`DONE`, `endedAt`), starts the next one (`ACTIVE`, `startedAt`, `endsAt` = now plus its limit, at most the session deadline) and sends `phase:changed`. A running agent answer of the old phase is dropped. Then the agent introduces the new phase with a message.
- `phase:respond` with `accept: false` removes the proposal. The next proposal comes at the earliest 3 minutes later. When the phase time is up, the phase timer proposes again after these 3 minutes.
- The proposal lives in Redis (`live-session:<id>:phase-proposal`, and `live-session:<id>:next-proposal-at` for the 3 minute pause). The session end and the account delete remove both keys.
- Silence: 60 seconds without a user message, a board change (more than a move) or an accepted phase change starts an agent turn. Then the agent waits for the next user activity. Own turns (board change, silence, phase timer) are at least 20 seconds apart and never run while the user records.

Full session state (spec 005/R1): the session summary of `POST /api/sessions`, plus `startedAt`, `deadlineAt`, `endedAt` (ISO times or null), phases with `board` (`{ nodes, edges }` as in `board:update`, the newest version from Redis), `boardVersion`, `startedAt`, `endsAt`, `endedAt`, `messages` (as in `message:new`, oldest first), `requirements` (released only, as in `requirement:new`, oldest first), `observations` (as in `observation:new`, oldest first), `pendingPhaseProposal` (`{ nextPhase }` as in `phase:proposed` while a proposal waits, else null), `agentThinking`, `voiceOutput` (the speaker switch, spec 006/R8) and `voiceAvailable` (false when the server has no voice provider). The acknowledgements of `session:start` and `session:end` have the same voice fields.

### Server to client

| Event | Payload | Purpose |
|---|---|---|
| `session:state` | full session state | Not sent: the full state is the data of the `session:join` acknowledgement. The client joins again after a reconnect. |
| `message:new` | `id`, `role` (`USER` or `AGENT`), `source` (`TEXT` or `VOICE`), `text`, `createdAt` | New message, including the text of the user's recording |
| `agent:thinking` | `active` (true or false) | "Agent is thinking" indicator |
| `agent:audio` | `messageId`, `audio` (binary), `mimeType` (`audio/mpeg`) | Agent voice of the message `messageId`, sent after its `message:new` when the speaker switch is on. No audio is made while the user records, and none if text to speech fails. The text always stays. |
| `observation:new` | `id`, `phaseId`, `criterion` (criterion key of the phase), `criterionName` (Polish name), `sentiment` (`POSITIVE` or `NEGATIVE`), `text` (up to 120 characters), `createdAt` | Live note for the panel. Sent only when the session has live notes on. |
| `requirement:new` | `id`, `text`, `phaseId` (phase in which it was released), `releasedAt` (ISO time) | New requirement for the list next to the board |
| `phase:proposed` | `nextPhase`: `{ id, key, name }` | The agent proposes the next phase. See "Phases". |
| `phase:changed` | `phase` (a phase of the full state: the new `ACTIVE` phase with its empty board), `endsAt` (ISO time) | The next phase started. The phase before it is now `DONE`. |
| `timer:warning` | `secondsLeft` | Warning 5 minutes before the session ends (`secondsLeft` is 300). Sent once. It is not sent again after a restart inside the last 5 minutes: the client also shows the warning from `deadlineAt`. |
| `session:status` | `status` | Status change: `IN_PROGRESS` after `session:start`, `EVALUATING` or `ABANDONED` at the end, then `COMPLETED` or `EVALUATION_FAILED` when the evaluation finishes. `EVALUATING` again after a retry (`POST /api/sessions/:id/evaluation`) |
| `error` | `code`, `message` | Reserved. The server never sends it: every error answers a client event in its acknowledgement. |

### Error codes

Used in acknowledgements `{ ok: false, error: { code, message } }`. `UNAUTHORIZED` is the exception: it appears only as the `data` of `connect_error`. `INTERNAL_ERROR` can also appear there when the login check fails.

| Code | When |
|---|---|
| `UNAUTHORIZED` | No valid login session at the handshake. Only as `connect_error` data; the server refuses the connection. A logout closes open connections with `disconnect` (`io server disconnect`), not with this code. |
| `NOT_FOUND` | The session does not exist or belongs to another user. |
| `VALIDATION_FAILED` | The payload breaks the contract. |
| `INVALID_STATE` | The event is not allowed in the current status or phase, for example a second `session:start`. |
| `STALE_BOARD_VERSION` | `board:update` with a version that is not the next one. The client reloads the state. |
| `VOICE_FAILED` | Speech to text failed or returned no text. |
| `INTERNAL_ERROR` | Unexpected server error. The server logs it. Also the `connect_error` data when the login check at the handshake fails. |

## Course grading coverage

| Criterion | Points | Covered by |
|---|---|---|
| GET, POST, PUT, DELETE | 3 | Account, tasks, sessions. `PUT /api/users/me`, `PUT /api/tasks/:id`, `PUT /api/users/:id/role`. |
| HTTP codes | 3 | 11 codes, see "HTTP codes" |
| Authentication and authorization | 3 | Login cookie, `ADMIN` role, access only to own sessions |
| Protection against basic attacks | 3 | Input validation, Prisma parameterized queries, `httpOnly` cookie, rate limit, security headers and Content-Security-Policy in nginx (`apps/web/security-headers.conf`), `apps/api/test/security.e2e-spec.ts` |
| Caching | 3 | `GET /api/modes`, `GET /api/tasks`, `GET /api/tasks/available`, `GET /api/progress` |
| Dynamic updates without page reload | 2 | WebSocket API |
| User feedback | 2 | One error format, `agent:thinking`, `timer:warning`, `session:status`, success messages after profile save, task save, role change, session delete and account delete |
| View update after data changes | 3 | Server events update the session screen. Status changes update history and result views. |
