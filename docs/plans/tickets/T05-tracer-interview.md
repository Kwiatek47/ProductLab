---
id: T05
title: Tracer bullet - first interview turn (System Design, text)
type: AFK
status: in-review
iteration: 1
wave: 1
group: W1-B
blocked_by: [T04]
specs: ["002", "003", "005"]
stories: ["002/US1", "002/US5", "003/US2", "003/US4", "003/US5", "005/US1", "005/US2"]
integration: ""
---

# T05: Tracer bullet - first interview turn (System Design, text)

## Goal

A logged-in user starts a System Design session on a seeded task, reads the brief, clicks "Zaczynamy", gets the agent's first question and exchanges text messages with the interviewer. This proves REST, WebSocket, the harness, Redis live state and the LLM client end to end.

## Scope

- Spec requirements: `002/R1` to `002/R4` (System Design only), `003/R1`, `003/R3`, `003/R5` to `003/R8`, `005/R1` to `005/R4`, `005/R6` (minimal plan: phase and time hint), `005/R8` (context without board), `005/R9`, `005/R10`, `005/R19`, `005/R20`.
- Prisma: `Task`, `Session`, `SessionPhase`, `Requirement`, `Message` and migrations. Every model below `User` deletes in cascade.
- api: `catalog` (definitions in code, `GET /api/modes`, seed with at least 2 System Design tasks per level), `sessions` (create with random draw, delete `CREATED`, ownership), `realtime` gateway (cookie auth, `session:join`, `session:start`, `message:send`, acknowledgements, error codes), `harness` (session queue, minimal interview plan, interviewer, context builder), event bus, `LlmClient` interface with an OpenAI implementation and a fake, `SessionStateStore` in Redis.
- web: on the home placeholder, a minimal start (level choice, System Design). Session screen layout from artboard "3. Sesja" with the brief (state 1.1) and the conversation panel. No board and no side lists yet.

## Out of scope

- Board (T06). Clocks, end and resume (T07). Requirements and live notes (T08). Full home page and task dialog (T09).

## Acceptance criteria

- [x] `002/A1`: `GET /api/modes` without login returns modes, phases, 900 s per phase, levels.
- [x] `002/A5`: Seed gives 2 active tasks per mode and level in code; second run adds nothing.
- [x] `003/A1`: Create returns 201, `CREATED`, phases in order, definition version.
- [x] `003/A3`: Draw prefers unsolved tasks with a fixed random source.
- [x] `003/A5`: Second active session returns 409 with its id.
- [x] `003/A6`: Language defaults to the user's default.
- [x] `003/A7`: Owner deletes a `CREATED` session and can create a new one.
- [x] `005/A1`: `session:join` of another user's session gives `NOT_FOUND`; own session returns full state.
- [x] `005/A2`: `session:start` sets `IN_PROGRESS` and deadline, thinking events, first agent message; second start fails.
- [x] `005/A3`: A user message gives one interviewer call with the R8 context and one agent message; both stored.
- [x] `005/A4`: A newer message during a slow call drops the older answer.
- [x] `005/A7`: Invalid LLM answer retried once, then the fallback sentence.
- [x] `005/A14`: Manual: state 1.2 after "Zaczynamy" and a text exchange.

## Test boundaries

- WebSocket through `socket.io-client` against the Nest app, with the fake `LlmClient`.
- Harness through exported classes with a fake clock and a fake `LlmClient`, no database.
- Sessions and catalog with real PostgreSQL and Redis.

## Files and hotspots

- Creates `apps/api/src/realtime`, `harness`, `sessions`, `catalog`, `llm`, `events` and the session screen in `apps/web`. T06, T07, T08, T14 and T15 extend these files.

## Handoff

- Date: 2026-11-24
- Branch: ticket/T05-tracer-interview
- State: done and verified

### Behaviour
- `GET /api/modes` works without login. It returns the definition version, System Design with its one phase (900 s), the total time and the levels (`002/R1`, `002/R2`). Only System Design is defined in code. T14 adds the other modes.
- A seed adds 6 System Design tasks (2 per level). A second run adds nothing. It runs under a PostgreSQL advisory lock (`002/R4`).
- `POST /api/sessions` with `mode` and `level` (optional `language`, `liveNotes`) draws a random active task. Tasks the user never `COMPLETED` come first. It creates the session with one `SessionPhase` per phase and the definition version (`003/R1`, `003/R3`, `003/R8`). Language defaults to the user's default, live notes to on (`003/R6`).
- A second create while a session is `CREATED` or `IN_PROGRESS` gives 409 with `activeSessionId` (`003/R5`). The check runs under a row lock on the user.
- `DELETE /api/sessions/:id` deletes an own `CREATED` session (204). Other statuses give 409. Another user's session gives 404 (`003/R7`).
- WebSocket `session:join` checks ownership (`NOT_FOUND`) and returns the full state in the acknowledgement, without hidden notes (`005/R1`).
- `session:start` (only in `CREATED`) sets `IN_PROGRESS`, starts phase 0, sets the deadline, stores the live state in Redis and emits `session:status`. The harness asks the first question, with `agent:thinking` true before it and false after it (`005/R2`, `005/R10`).
- `message:send` (1 to 2000 characters, not blank) stores the message, emits `message:new` and queues a turn. Each turn makes one interviewer call with the phase definition, the task with hidden notes, the conversation, the plan hint, the level and the language (`005/R3`, `005/R8` without board).
- The session queue handles one event at a time per session. A newer event aborts the running turn, and its answer is dropped (`005/R4`).
- A broken or failed LLM answer is retried once. Then the fallback sentence in the session language is sent, and the session continues (`005/R9`).
- Messages are written to PostgreSQL before they are emitted (`005/R19`). The harness reads and writes only through `InterviewSessions` and publishes only on `EventBus` (`005/R20`).
- web: React Router routes `/login`, `/` and `/sessions/:id`. The home page has a minimal quick start: System Design, level Junior, Mid or Senior, and "Wylosuj i zacznij". A 409 opens the active session. A 404 shows "Brak zadań dla tego trybu i poziomu.". The session screen shows the brief (state 1.1) with "Wróć" and "Zaczynamy". After the start it shows a board placeholder and the "Rozmowa" panel with messages, thinking dots and a text field (state 1.2).

### Changed modules
- `apps/api/prisma/schema.prisma`, migration `20261124142246_add_task_and_session`: `Task`, `Session`, `SessionPhase`, `Requirement`, `Message` and enums `Level`, `SessionStatus`, `PhaseStatus`, `MessageRole`, `MessageSource`. Every model below `User` deletes in cascade. `Session.task` is `Restrict`.
- `apps/api/src/catalog`: `definitions.ts` (`PhaseDefinition`, `ModeDefinition`, `DEFINITION_VERSION`, `findMode`, `findPhase`, `totalSeconds`), `GET /api/modes`, `CatalogService.drawTask`, `chooseTask`, `seed-tasks.ts`. `src/seed.ts` is the seed entry point (`pnpm --filter api seed` after a build).
- `apps/api/src/common/random.ts`: injectable `Random` (`MathRandom` by default).
- `apps/api/src/common/http-exception.filter.ts`: adds `activeSessionId` to the error body when present.
- `apps/api/src/sessions`: controller (create, delete), `SessionsService` (`create`, `delete`, `assertOwner`, `getState`, `start`, `addUserMessage`, `saveAgentMessage`, `loadTurn`), views, `SessionStateStore` with `RedisSessionStateStore` (key `live-session:<id>`).
- `apps/api/src/harness`: `SessionQueue`, `interviewHint` (minimal plan), `Interviewer` (schema, parser, retry, fallback), `buildInterviewerRequest`, the `InterviewSessions` port, `HarnessService`.
- `apps/api/src/events`: `EventBus` (global module).
- `apps/api/src/llm`: `LlmClient`, `OpenAiLlmClient` (plain `fetch`, structured output), `FakeLlmClient` (tests), `OfflineLlmClient` and `createLlmClient` (global `LlmModule`).
- `apps/api/src/realtime`: gateway events `session:join`, `session:start` and `message:send`, payload validation, error mapping in `acknowledge`.
- `apps/api/Dockerfile`: runs the seed before the server. `docker-compose.yml`: passes `OPENAI_API_KEY` and `OPENAI_INTERVIEWER_MODEL`.
- `apps/web`: adds `react-router` and `socket.io-client`. `App.tsx` (routes), `pages/HomePage.tsx` (quick start), `pages/SessionPage.tsx`, `session-socket.ts`, `labels.ts`, `api.ts` (types and calls).
- Docs: `docs/api.md` (modes, sessions, WebSocket payloads, full state, `INTERNAL_ERROR`), `docs/architecture.md` (status, seed at start, offline interviewer), `.env.example`, `CLAUDE.md` (seed command).

### Tests
- `apps/api/test/catalog.e2e-spec.ts`: `002/A1` "returns the modes with phases in order, 900 seconds per phase, the total time and the levels without login". `002/A5` "gives every mode and level in code at least 2 active tasks, and a second run adds no rows".
- `apps/api/test/sessions.e2e-spec.ts`: `003/A1` "returns 201 with status CREATED, the phases in the mode order and the definition version". `003/A3` "draws the task the user has not solved, and one of the solved tasks when all are solved", plus the unit tests in `src/catalog/catalog.service.spec.ts`. `003/A5` "returns 409 with the active session id when a session is CREATED" and "... IN_PROGRESS". `003/A6` "uses the user's default language when the body has no language, and live notes on". `003/A7` "lets the owner delete a CREATED session (204) and then create a new one", plus the 404 and 409 cases.
- `apps/api/test/live-session.e2e-spec.ts` (socket.io-client, fake LLM, fake clock): `005/A1` "gives NOT_FOUND for a session of another user" and "returns the full state of an own session, without the hidden notes". `005/A2` "sets IN_PROGRESS and the deadline, emits thinking true and false around the first agent message, and a second start fails". `005/A3` "stores the message, emits it, and makes one interviewer call with the context, answered by one agent message". `005/A4` "shows only the answer to the newer message when it arrives during a slow call". `005/A7` "sends the fallback sentence after two invalid answers, and the session continues". Also validation and state errors.
- Unit tests without a database: `src/harness/interviewer.spec.ts` (`005/A7`: one retry, fallback in PL and EN, no third call), `harness.service.spec.ts` (`005/A2`, `005/A3`, `005/A4`), `session-queue.spec.ts` (`005/R4`), `interview-plan.spec.ts`, `context-builder.spec.ts` (`005/R8` fields), `src/llm/openai-llm.client.spec.ts` (stubbed `fetch`), `src/llm/llm.module.spec.ts`.
- `apps/web/src/pages/SessionPage.test.tsx`, `HomePage.test.tsx`, `App.test.tsx` (routes, join from the URL, redirect to `/login`).

### Verification
- `pnpm --filter api test`: 47 of 47 passed (10 suites).
- `pnpm --filter api test:e2e` with `DATABASE_URL=.../productlab_t05` and `REDIS_URL=redis://localhost:6379/5`: 64 of 64 passed (6 suites). Before the review fixes it also passed 3 times in a row.
- `pnpm --filter api typecheck`: exit 0. `pnpm --filter api lint`: exit 0. `pnpm --filter api prisma:check`: "No difference detected."
- `pnpm --filter web test`: 30 of 30 passed (4 files). `pnpm --filter web typecheck`: exit 0. `pnpm --filter web lint`: exit 0. `pnpm --filter web build`: built.
- Harness coverage (jest `--coverage` on `src/harness`): 88.5% of statements, 91.9% of lines. `interview-plan.ts` and `context-builder.ts`: 100%.
- Mutation checks: each of these changes made the matching tests fail: draw from all tasks, no active session check, no abort check in the interviewer, only one attempt.
- Seed on a fresh database: "6 task(s) added". Second run: "0 task(s) added".
- Manual `005/A14` (Playwright against `node dist/main.js` without `OPENAI_API_KEY` and the Vite dev server, no Docker). `/` goes to `/login`. After register, the home page shows "Projekt systemu · 15 min". "Wylosuj i zacznij" with Senior opens the brief with the task, the phase, 15 min, the board rule and "Zegar ruszy po kliknięciu „Zaczynamy”". "Wróć" returns home, and a new create works. "Zaczynamy" shows the first agent message (state 1.2). A sent message appears, the field clears and the agent answers. After a reload, the 3 messages are still there. Quick start with an active session opens it. At 360 px there is no horizontal scroll. I ran it again after the review fixes with the same result.
- The UI prototype on claude.ai was not reachable. The screens follow the spec text for artboard "3. Sesja" (states 1.1 and 1.2), not the artboard itself. The author should compare them.
- `/code-review` (medium) on the branch found 8 issues. All are fixed. `session:join` now reads the state after joining the room, and the client merges the join acknowledgement. The strict OpenAI schema has no `maxLength`. The draw runs on the transaction connection. An empty `OPENAI_INTERVIEWER_MODEL` fails at start. Docker passes the OpenAI variables. The offline client keeps no state. Failed LLM calls are logged (message only). Delete works only for `CREATED`.

### Open issues
- No real OpenAI call was made: there is no key, and T02 is open. The request format (Chat Completions, `response_format` `json_schema` strict) is checked only with a stubbed `fetch`. T02 or T24 should make one real call.
- Without `OPENAI_API_KEY`, the api uses `OfflineLlmClient`. Every agent message is the same fixed Polish question, and a warning is logged at start. This also applies in Docker until a key is set.
- `003/R4` (planned requirement rows at creation) is not done. The `Requirement` table exists. T08 owns it.
- `POST /api/sessions` does not accept `taskId` yet (400, unknown field). T09 owns `003/R2`.
- `session:state` is never emitted. The state is the `session:join` acknowledgement, and `docs/api.md` says so. The author may want to remove the row.
- The interviewer prompt is a first version in English with a "Speak Polish" or "Speak English" line. It needs tuning in T24.
- The Send button stays enabled while the agent thinks. T07 adds state 2.5 (Send disabled).
- Merge note: T11 changed `apps/api/test/test-app.ts` and `app.setup.ts`. This branch also changes `test-app.ts`: a second parameter `overrides` with `random` and `llm`, and a `FakeLlmClient` by default. Expect a small conflict there.

### For the next agents
- Definitions: `apps/api/src/catalog/definitions.ts`. T14 adds the `PRODUCT_SENSE` and `UI` phases and modes. Change `DEFINITION_VERSION` when a definition changes.
- Harness entry: `HarnessService.handle(sessionId, { type })`. `TurnTrigger` in `harness/interview-plan.ts` is `'start' | 'user-message'`. T06 adds the board change trigger, T07 adds timers and silence. `requireSay` is always true now. Own-initiative turns (T06) should pass false.
- Dropped answers: when a newer event aborts a turn, the newer turn answers with the full conversation. If a board change aborts a user-message turn (T06), the newer turn must still answer the user (`005/R7`).
- Context: `buildInterviewerRequest(turn, phase, hint)` in `harness/context-builder.ts`. T06 adds the board text. T08 adds requirements and covered topics to `interviewHint`. Notes are already in the schema and validated (`InterviewerNote`), but not stored or emitted (T08).
- Sessions port: `InterviewSessions` (`loadTurn`, `saveAgentMessage`). Add new methods there and implement them in `SessionsService`. `HarnessModule` maps the port with a typed factory.
- Live state: `SessionStateStore` (key `live-session:<id>`, JSON with `currentPhaseId`, `currentPhaseOrder`, `phaseEndsAt` and `deadlineAt` in ms). `SessionsService` rebuilds it from PostgreSQL when Redis lost it. T06 adds the board, T07 adds timers.
- Events: publish on `EventBus` with `{ type, payload }`. The gateway emits `type` to the room `session:<id>`. Extend the `SessionEvent` union in `events/event-bus.ts`.
- WebSocket handlers: wrap them in `acknowledge()`, validate with `validatePayload(Dto, payload)` and get the session with `joinedSession(socket)`. Nest `NotFoundException`, `ConflictException` and `BadRequestException` map to `NOT_FOUND`, `INVALID_STATE` and `VALIDATION_FAILED`.
- Tests: `createTestApp(clock?, { random?, llm? })`. The default LLM is a new `FakeLlmClient`. `FakeLlmClient.reply(...)` queues text, errors or promises (`deferred()` for a slow model). `registerUser(app)` is in `test/users.ts`. Use `anyString` from `test/matchers.ts` instead of `expect.any(String)` inside object literals (lint rule `no-unsafe-assignment`). In socket tests, register event listeners before the action that triggers them.
- web: `openSessionSocket()` is in `session-socket.ts`. Tests mock it with `FakeSessionSocket` from `test-helpers.ts` (`respond`, `emitFromServer`, `connect`). Fixtures: `createdState`, `startedState`, `testModes`. Labels are in `labels.ts`. `notifyUnauthorized()` is in `api.ts`.
- Messages have `seq` (autoincrement) for their order. Order by `seq`, not `createdAt`. `createdAt` comes from the injected `Clock`.
- T19: account delete cascades through sessions. The history delete must extend `SessionsService.delete`, which now allows only `CREATED`.
