---
id: T05
title: Tracer bullet - first interview turn (System Design, text)
type: AFK
status: in-progress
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

- [ ] `002/A1`: `GET /api/modes` without login returns modes, phases, 900 s per phase, levels.
- [ ] `002/A5`: Seed gives 2 active tasks per mode and level in code; second run adds nothing.
- [ ] `003/A1`: Create returns 201, `CREATED`, phases in order, definition version.
- [ ] `003/A3`: Draw prefers unsolved tasks with a fixed random source.
- [ ] `003/A5`: Second active session returns 409 with its id.
- [ ] `003/A6`: Language defaults to the user's default.
- [ ] `003/A7`: Owner deletes a `CREATED` session and can create a new one.
- [ ] `005/A1`: `session:join` of another user's session gives `NOT_FOUND`; own session returns full state.
- [ ] `005/A2`: `session:start` sets `IN_PROGRESS` and deadline, thinking events, first agent message; second start fails.
- [ ] `005/A3`: A user message gives one interviewer call with the R8 context and one agent message; both stored.
- [ ] `005/A4`: A newer message during a slow call drops the older answer.
- [ ] `005/A7`: Invalid LLM answer retried once, then the fallback sentence.
- [ ] `005/A14`: Manual: state 1.2 after "Zaczynamy" and a text exchange.

## Test boundaries

- WebSocket through `socket.io-client` against the Nest app, with the fake `LlmClient`.
- Harness through exported classes with a fake clock and a fake `LlmClient`, no database.
- Sessions and catalog with real PostgreSQL and Redis.

## Files and hotspots

- Creates `apps/api/src/realtime`, `harness`, `sessions`, `catalog`, `llm`, `events` and the session screen in `apps/web`. T06, T07, T08, T14 and T15 extend these files.

## Handoff

Filled by `/handoff` when the ticket is implemented.
