# ProductLab: API

Initial contracts for REST and WebSocket. Status on 2026-11-24: draft. Implemented so far: health, register, login, logout, `me`, `GET /api/modes`, `POST /api/sessions` (without `taskId`), `DELETE /api/sessions/:id`, and the WebSocket events `session:join`, `session:start`, `message:send`, `voice:send`, `voice:output` and `voice:recording` with `message:new`, `agent:thinking`, `agent:audio` and `session:status`. A spec in [specs/](specs/README.md) may refine a contract. When it does, update this file in the same change.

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

- Lists are paginated with `?page=1&limit=20`. The response is `{ items, total, page, limit }`.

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

Login cookie (spec 001/R4):
- Name `productlab_session`. The value is only the login session id. Flags: `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`, `Max-Age=604800` (7 days).
- Register and login set it. Every authenticated request sends it again with a new `Max-Age`, because the login session is extended to 7 days. Logout clears it with `Max-Age=0`.
- Register or login with the cookie of an existing login session deletes that login session first.

Bodies:
- `POST /api/auth/register` takes `{ email, password, displayName }`. Email is a valid email, stored in lower case. Password has 8 to 72 characters. Display name has 1 to 40 characters and is not only spaces.
- `POST /api/auth/login` takes `{ email, password }`.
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
| GET | `/api/tasks/available` | Active tasks for the logged-in user, filters `mode`, `level`, `status` (`NEW`, `TRIED`, `SOLVED`). Each item: id, title, text, modes, level, own status, best score. No hidden notes. | 200, 401 |
| GET | `/api/tasks` | Task list, filters `mode`, `level`, `archived` | 200, 401, 403 |
| POST | `/api/tasks` | Create a task | 201, 400, 401, 403 |
| PUT | `/api/tasks/:id` | Update a task | 200, 400, 401, 403, 404 |
| DELETE | `/api/tasks/:id` | Archive a task. It is not deleted. | 204, 401, 403, 404 |

`GET /api/modes` returns (spec 002/R2):

```json
{
  "definitionVersion": "2026-11-24.1",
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

All `/api/tasks` operations except `GET /api/tasks/available` need the `ADMIN` role. A regular user picks a task from `GET /api/tasks/available`, or lets the system pick one when it creates a session.

### Sessions and results

| Method | Path | What it does | Codes |
|---|---|---|---|
| POST | `/api/sessions` | Create a session: mode, level, language, live notes on or off, optional `taskId`. Without `taskId` the system picks a random task. | 201, 400 task does not support the mode, 401, 404 task not found or archived, 409 active session exists |
| GET | `/api/sessions` | Own session history, filter `status` | 200, 401 |
| GET | `/api/sessions/:id` | Details: task, phases, boards, conversation, requirements, live notes | 200, 401, 404 |
| DELETE | `/api/sessions/:id` | Delete a session from the history | 204, 401, 404, 409 session in progress |
| GET | `/api/sessions/:id/evaluation` | Session result | 200, 401, 404 no result |
| POST | `/api/sessions/:id/evaluation` | Retry a failed evaluation | 202, 401, 404, 409 wrong status |
| GET | `/api/progress` | Progress statistics of the current user | 200, 401 |

A session of another user returns 404, not 403. Nobody can check whether a session id exists.

`POST /api/sessions` (spec 003):
- Body: `{ mode, level, language?, liveNotes?, taskId? }`. `mode` is a mode key from `GET /api/modes`, `level` is `JUNIOR`, `MID` or `SENIOR`, `language` is `PL` or `EN` (default: the user's `defaultLanguage`), `liveNotes` is a boolean (default `true`). `taskId` comes with T09; until then it is an unknown field (400).
- Response 201, the session summary: `{ id, status, mode, level, language, liveNotes, definitionVersion, createdAt, task: { id, number, title, text }, phases: [{ id, order, key, name, timeLimitSeconds, status }], totalSeconds }`. The task never has hidden notes. Phase `status` is `PENDING`, `ACTIVE` or `DONE`.
- 409 when the user has a `CREATED` or `IN_PROGRESS` session. The error body adds `activeSessionId`.
- 404 with message `no task` when no active task matches the mode and level.

`DELETE /api/sessions/:id` deletes the session with its phases and messages. For now only a `CREATED` session can be deleted ("Wróć" in the brief, spec 003/R7); any other status gives 409. The delete from the history comes with T19.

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

- The connection uses the same login cookie as REST. There is no separate login. Without a valid login session the server refuses the handshake: the client gets `connect_error` with `data: { code: "UNAUTHORIZED", message: "Login required" }`.
- Logout, or a new login with the same cookie, closes the open connections of that login session. The client gets `disconnect` with the reason `io server disconnect`.
- Every client event gets an acknowledgement: `{ ok: true, data? }` or `{ ok: false, error: { code, message } }`.
- Payloads are validated with the same rules as REST.

### Client to server

| Event | Payload | What it does |
|---|---|---|
| `session:join` | `{ sessionId }` | Joins the session. The acknowledgement data is the full state. Also used to resume after a page refresh or a reconnect. |
| `session:start` | none | Starts the conversation. Only allowed in status `CREATED`. The acknowledgement data is the full state after the start. |
| `board:update` | `phaseId`, `version`, `nodes`, `edges` | Full board state, sent 0.5 seconds after the last change. An older version is rejected. |
| `message:send` | `{ text }` (1 to 2000 characters, not only spaces) | Text message. Only allowed in `IN_PROGRESS`. The acknowledgement data is the stored message, the same as in `message:new`. |
| `voice:send` | `{ audio, mimeType, durationMs }` | Recording from the talk button. The server converts it to text. See "Voice". |
| `voice:output` | `{ enabled }` (true or false) | Speaker switch: turns the agent voice on or off for this session. On by default. When off, the server sends no `agent:audio`. The acknowledgement data is `{ enabled }`. |
| `voice:recording` | `{ active }` (true or false) | The user pressed (`true`) or released without sending (`false`) the talk button. While the user records, the agent takes no own-initiative turn. |
| `phase:respond` | `accept` (true or false) | Answer to a phase change proposal |
| `session:end` | none | The user ends the session |

The server detects silence and timers itself. The client does not send them.

`session:start`, `message:send` and the `voice:*` events need an earlier `session:join` on the same connection, else `INVALID_STATE`.

Voice (spec 006):
- `voice:send`: `audio` is binary (an `ArrayBuffer` from the browser) of 1 to 2,000,000 bytes. `mimeType` is `audio/webm`, `audio/ogg`, `audio/mp4`, `audio/mpeg` or `audio/wav`, optionally with parameters such as `;codecs=opus`. `durationMs` is the recording length, an integer from 1 to 60000. Anything else gives `VALIDATION_FAILED`. The server cannot measure the audio length itself, so it trusts `durationMs` and limits the size.
- `voice:send` is allowed only in `IN_PROGRESS` and not while the agent thinks (`INVALID_STATE`). The one exception: a recording that this connection announced with `voice:recording` before the agent began to think is accepted, so the user does not lose a long answer. When speech to text fails or finds no words, the error is `VOICE_FAILED` and no message is stored. Otherwise the acknowledgement data is the stored message with `source: VOICE`, the same as in `message:new`, and the agent takes a turn.
- `voice:send` also ends the recording started by `voice:recording`. A closed connection ends it too. The server ignores a recording flag older than 65 seconds.
- The server never stores or logs the audio. Only the text is stored.
- Without an ElevenLabs key on the server, `voiceAvailable` in the full state is `false`, `voice:send` gives `VOICE_FAILED` with message `Voice is not configured on the server`, and no `agent:audio` is sent.
- `voice:output` is allowed only in `IN_PROGRESS`. The value lives in the live session state in Redis (key `live-session:<id>:voice-output`), so a new `session:join` returns it. A new session starts with the voice on.

Full session state (spec 005/R1): the session summary of `POST /api/sessions`, plus `startedAt`, `deadlineAt`, `endedAt` (ISO times or null), phases with `board`, `boardVersion`, `startedAt`, `endsAt`, `endedAt`, `messages` (as in `message:new`, oldest first), `requirements` (released only), `observations`, `pendingPhaseProposal` (null until T14), `agentThinking`, `voiceOutput` (the speaker switch, spec 006/R8) and `voiceAvailable` (false when the server has no voice provider). `session:start` returns the same voice fields.

### Server to client

| Event | Payload | Purpose |
|---|---|---|
| `session:state` | full session state | Not sent: the full state is the data of the `session:join` acknowledgement. The client joins again after a reconnect. |
| `message:new` | `id`, `role` (`USER` or `AGENT`), `source` (`TEXT` or `VOICE`), `text`, `createdAt` | New message, including the text of the user's recording |
| `agent:thinking` | `active` (true or false) | "Agent is thinking" indicator |
| `agent:audio` | `messageId`, `audio` (binary), `mimeType` (`audio/mpeg`) | Agent voice of the message `messageId`, sent after its `message:new` when the speaker switch is on. No audio is made while the user records, and none if text to speech fails. The text always stays. |
| `observation:new` | `criterion`, `sentiment` (`POSITIVE` or `NEGATIVE`), `text` | Live note for the panel |
| `requirement:new` | `id`, `text` | New requirement for the list next to the board |
| `phase:proposed` | `nextPhase` | The agent proposes the next phase |
| `phase:changed` | `phase`, `endsAt` | New phase and its time limit |
| `timer:warning` | `secondsLeft` | Warning 5 minutes before the session ends |
| `session:status` | `status` | Status change, for example `EVALUATING` or `COMPLETED` |
| `error` | `code`, `message` | Error not linked to a specific client event |

### Error codes

Used in acknowledgements `{ ok: false, error: { code, message } }` and in the `error` event.

| Code | When |
|---|---|
| `UNAUTHORIZED` | No valid login session. The connection is closed. |
| `NOT_FOUND` | The session does not exist or belongs to another user. |
| `VALIDATION_FAILED` | The payload breaks the contract. |
| `INVALID_STATE` | The event is not allowed in the current status or phase, for example a second `session:start`. |
| `STALE_BOARD_VERSION` | `board:update` with a version that is not the next one. The client reloads the state. |
| `VOICE_FAILED` | Speech to text failed or returned no text. |
| `INTERNAL_ERROR` | Unexpected server error. The server logs it. |

## Course grading coverage

| Criterion | Points | Covered by |
|---|---|---|
| GET, POST, PUT, DELETE | 3 | Account, tasks, sessions. `PUT /api/users/me`, `PUT /api/tasks/:id`, `PUT /api/users/:id/role`. |
| HTTP codes | 3 | 11 codes, see "HTTP codes" |
| Authentication and authorization | 3 | Login cookie, `ADMIN` role, access only to own sessions |
| Protection against basic attacks | 3 | Input validation, Prisma parameterized queries, `httpOnly` cookie, rate limit |
| Caching | 3 | `GET /api/modes`, `GET /api/tasks`, `GET /api/tasks/available`, `GET /api/progress` |
| Dynamic updates without page reload | 2 | WebSocket API |
| User feedback | 2 | One error format, `agent:thinking`, `timer:warning`, `session:status` |
| View update after data changes | 3 | Server events update the session screen. Status changes update history and result views. |
