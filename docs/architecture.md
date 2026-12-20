# ProductLab: architecture

This file is the source of truth for HOW we build. WHAT we build is in [product.md](product.md). The API contracts are in [api.md](api.md).

Status on 2026-12-20: CI/CD works. `apps/api` has the health check, accounts (register, log in, log out, login sessions in Redis, a global login guard, the Socket.IO login check, profile edit, account delete), the definitions of all 3 modes and their phases and the task seed for every mode, the first admin from `ADMIN_EMAIL` in the seed, the available task list with own status, a roles guard, the admin task catalog (`/api/tasks`), the admin user list and role changes (`/api/users`), session create (random or chosen task), list, details and delete (history delete of every status except `IN_PROGRESS`), the interview over WebSocket (session queue, interview plan with requirement release and covered topics, interviewer, live notes, `LlmClient`, event bus, live state in Redis), the boards of all 3 phases (`board:update`, live boards in Redis, save to PostgreSQL 30 seconds after the first unsaved change and at a phase change, board translator with UI screens and their blocks, board change trigger), phase changes (`phase:proposed`, `phase:respond`, `phase:changed`, proposal by the phase timer or by `requestPhaseChange`, a 3 minute pause after a decline, boards of earlier phases in the context), the silence trigger, the session clock (warning, phase timer, end by deadline or by the user, timers rebuilt at start), voice (`SpeechToText` and `TextToSpeech` with ElevenLabs over plain `fetch`, push-to-talk, agent audio, speaker switch, no own turn while the user records), and the evaluation (one evaluator call in the background after the end, one retry, the score calculated by code, `GET /api/sessions/:id/evaluation`, the retry `POST /api/sessions/:id/evaluation`, evaluations restarted at start), progress statistics (`GET /api/progress`) and the `Cache` interface in Redis (`src/cache`), which caches progress, the modes and the task lists. `apps/web` has the login page, React Router routes, a home page with the profile dialog, the active session banner and the tabs "Zadania" (task list, filters, task dialog), "Szybki start", "Historia" (status filter, pages, live refresh while a session is evaluated, "Ponów" for a failed evaluation) and "Postępy" (tiles and the criteria chart in plain SVG), both forms with the conversation language and the live notes switch, the admin panel with the task catalog and the users section (`/admin`, only for admins), and the session screen with the brief, the phase stepper, the React Flow board with the palettes of all 3 phases and blocks inside UI screens, the phase proposal card (state 2.3), the conversation, the "Nowe wymagania" list, the "Notatki na żywo" panel, the talk button "Mów", agent audio playback, the speaker switch, the clocks, the warning, the reconnect banner, the end dialog and the end states: evaluating, result, failed (with "Oceń ponownie") and abandoned (below 768 px the board is read-only with a note and the conversation comes first), and the session details page (`/sessions/:id/details`: conversation, read-only boards, requirements, live notes, delete with confirmation), and success messages after a profile save, task save, role change, session delete and account delete (`components/Toast.tsx`). Sections marked "plan" describe the target. Update this file when the code starts to differ from it.

## Stack (fixed)

| Layer | Technology |
|---|---|
| Frontend | React.js (TypeScript), React Flow, Tailwind CSS |
| Backend | Node.js (NestJS), WebSocket through Socket.IO |
| Database | PostgreSQL, Redis |
| ORM | Prisma |
| CI/CD | GitHub Actions, Docker |
| LLM | OpenAI API |
| Voice | ElevenLabs (speech to text and text to speech) |
| Frontend build | Vite (added 2026-11-23, needed to build React) |
| Package manager | pnpm with workspaces, no extra monorepo tool |
| Tests | Jest for `api`, Vitest for `web` |
| Runtime | Node.js 24 (`.nvmrc`), TypeScript 6 |
| Routing in `web` | React Router (approved by the author on 2026-11-24) |
| Static files in Docker | nginx in the `web` image (approved by the author on 2026-11-24, serves the built frontend and forwards `/api` and `/socket.io` to `api`) |

Do not add technology outside this table without the author's approval. The stack is part of the registered project topic.

## Repository layout

```
apps/
  web/        frontend: React, React Flow, Tailwind CSS
  api/        backend: NestJS, Socket.IO, Prisma
docker-compose.yml   the whole app: web, api, PostgreSQL, Redis
docs/         product, architecture, API, specs, plans
.claude/      Claude Code configuration
.github/      GitHub Actions workflows
```

## System overview

- The web client talks to the API server in two ways: REST for resources and WebSocket for the live session.
- The API server is a single NestJS instance. Only the API server talks to PostgreSQL, Redis, OpenAI and ElevenLabs.
- PostgreSQL stores all permanent data. Redis stores login sessions, cache and the state of live sessions.
- Everything runs in Docker: `web`, `api`, PostgreSQL and Redis. One `docker compose up` starts the whole app locally.
- Diagrams: [diagrams/productlab.drawio](diagrams/productlab.drawio). Open it in draw.io (app.diagrams.net). It has 3 diagrams: high-level system design, backend server (core) and agent harness (core).

## Backend modules (plan)

| Module | Layer | Responsibility |
|---|---|---|
| REST controllers | Entry | Resources: auth, profile, tasks, sessions, results, progress. Return HTTP codes. |
| Realtime gateway | Entry | One Socket.IO connection per live session. Converts voice to text and agent text to voice through the voice client. Writes user messages and boards through Sessions and publishes `message:new` and `session:status` (`IN_PROGRESS`) itself. |
| Guards and pipes | Entry | Authentication, ownership and role checks, input validation, one error format. Used by REST and WebSocket. |
| Auth and users | Domain | Register, login, logout, profile, account delete, roles. |
| Account | Domain | `/api/users/me`: profile edit, and account delete across Auth and users, Sessions, Harness, the session clock and Cache. Its own module because Auth imports Users. |
| Catalog | Domain | Mode and phase definitions from code. Tasks from the database. Random task choice. |
| Sessions | Domain | Session creation, status, ownership, history, delete. Reads and writes everything a session produces, including live state. |
| Harness | Domain | Runs the live interview. See "Agent harness". |
| Evaluation | Domain | Final score in the background, retry after failure. |
| Progress | Domain | User statistics calculated from results. Read only. |
| Event bus | Domain | Internal events from the harness, the session clock, evaluation and the gateway itself to the browser connections. |
| Cache | Domain | The `Cache` interface in Redis (`src/cache`). Global module. Reads and deletes cache entries and entry groups. See "Redis". |
| Prisma | Integration | The only access to PostgreSQL. One connection pool. |
| Redis client | Integration | Login sessions, login rate limit, cache, live session state. |
| LLM client | Integration | The only code that knows OpenAI. |
| Voice client | Integration | The only code that knows ElevenLabs. |

## Module dependencies

| From | To | Why |
|---|---|---|
| REST controllers | Auth and users, Catalog, Sessions, Evaluation, Progress | Resource handling |
| Realtime gateway | Sessions | Check that the session belongs to the user; write user messages and boards; read the state |
| Realtime gateway | Event bus | Publish `message:new` of a user message and `session:status` `IN_PROGRESS` after the start; send every event of the bus to the browser |
| Realtime gateway | Voice client | Recording to text, agent answer to audio |
| Realtime gateway | Harness | Every event goes to the session queue |
| Sessions | Catalog | Random task and phase list when a session is created |
| Account | Auth and users, Sessions, Harness, Cache | Account delete: rows, login sessions, live state, running turns, cache entries |
| Harness | Catalog, Sessions, LLM client | Phase definition, state read and write, agent turn |
| Harness | Evaluation | Start the evaluation after the session ends |
| Evaluation | Sessions, Catalog, LLM client | Session data, criteria, evaluation call |
| Harness, Evaluation | Event bus, then Realtime gateway | Outgoing events to the browser |
| LLM client (offline and fake clients only) | Evaluation | They build a fixed evaluator answer from the criterion keys of the evaluator schema (`criterionKeysOf`). The OpenAI client does not. |
| Auth and users, Catalog, Sessions, Evaluation, Progress | Prisma | Permanent data |
| Auth and users, Catalog, Sessions, Progress | Redis client | Login sessions, cache, live state |
| Sessions, Evaluation, Account delete | Cache | Delete the progress and task list entries after a new session, a session delete, a new result or an account delete |
| Catalog | Cache | Read the modes and task lists; delete the task lists and progress entries after a task change |

Rules:
- The harness has no direct access to PostgreSQL or Redis. It reads and writes through Sessions. This keeps the harness testable without a database.
- The harness and evaluation never call the gateway. They publish events on the event bus.

## Agent harness (plan)

Principle: code controls the interview flow, the AI only talks. Evaluation is a separate step after the session.

| Part | Kind | What it does |
|---|---|---|
| Session queue | Code | Handles the events of one session one at a time. If a newer event arrives while the AI prepares an answer, the old answer is dropped. |
| Board translator | Code | Turns the React Flow board into short text: elements by type, connections, unconnected elements, and a list of changes since the last turn. Moving or resizing an element is not a change. |
| Interview plan | Code | Tracks the phase, the time, the topics already covered and the planned requirements. Decides when to release a planned requirement. Gives the interviewer one hint per turn. |
| Session clock | Code | Holds the warning and deadline timers of each session in progress, and starts the phase timer of the harness when a phase is not the last. Changes the phase on the session queue after the user accepts a proposal: Sessions saves the live boards, ends the phase and starts the next one in one transaction. Ends the session on the session queue, so a running answer is dropped. At the end, Sessions saves the live boards before the emptiness check and deletes the live state and the live boards, and the harness forgets the session. Account delete cancels the timers. Rebuilds the timers from the deadlines in Redis when the API starts. |
| Interviewer | AI, 1 call per turn | Returns one structured answer: `say` (text for the user, may be empty), `notes` (live notes), `coveredTopics`, `requestPhaseChange`. Code and the user decide if the phase really changes. |
| Evaluator | AI, 1 call per session | Runs after the session, in the background in the API process. Scores each criterion of the phases that ran from the conversation and the final boards as text. It does not see the live notes. One retry after an invalid answer or a failed call, then `EVALUATION_FAILED`. Code calculates the overall score. Sessions left in `EVALUATING` are evaluated again when the API starts, one after the other. A shutdown aborts the running evaluator calls and leaves those sessions in `EVALUATING`. An unexpected error gives `EVALUATION_FAILED`. |

**Triggers.** A user message, a board change (grouped 10 seconds after the last change), silence (60 seconds) and the phase timer go to the session queue. The agent speaks on its own at most once every 20 seconds and never while the user is recording. The agent always answers a question from the user. A board change that only moves elements starts no turn. When a newer event replaces the turn of a user message, the newer turn still answers the user. When it replaces the first turn of a new phase, the newer turn still introduces the phase. Any turn after the phase time proposes the next phase, unless a proposal waits, the phase is the last, or the 3 minute pause after a decline runs. A phase timer turn that fires early or inside the pause waits for the right time, and a proposing turn that fails tries again 20 seconds later. Delays use the injectable `Timers` (`src/common/timers.ts`), so tests move a fake clock instead of waiting.

**Context of one turn.** Phase definition, task with hidden notes, current board as text with the list of changes, the conversation so far, boards of earlier phases as text, the interview plan hint, level and language. There is no separate phase summary call. Add one later only if the context becomes too long.

**Answer check.** The answer must match a schema. On failure, retry once, then send a fixed fallback sentence.

**Definitions in code.** `PhaseDefinition` is one interface (goal, prompt part, criteria, palette, time limit) with 3 implementations. `ModeDefinition` is an ordered list of phases. Definitions are versioned in git. A session stores the definition version. A criterion score stores the criterion key and name, so old results stay readable after criteria change.

**Why this design.** Research on 2026-11-23 (12 interview products, vendor docs and papers) supports it:
- Products such as micro1 and Aced score after the conversation, in a separate step.
- AI judges rate their own text higher and tend to agree with the user. A separate evaluator with a rubric reduces this.
- Diagrams described as text work better for AI models than images. Models misread arrow direction in images.
- Conversation frameworks (Rasa CALM, Pipecat Flows) recommend that code controls the flow. This works with cheap models.
- Push-to-talk removes turn detection and echo, which Mercor describes as its hardest problem.
- No product documents new requirements during the interview. This part is our own design.

**Risks.** A cheap model may break the answer format or ignore the hint. A hint-driven interviewer may sound scripted. Test early with about 10 scripted sessions.

## Session lifecycle

| Status | Meaning |
|---|---|
| `CREATED` | Session and phases exist, the conversation has not started. |
| `IN_PROGRESS` | The conversation runs. |
| `EVALUATING` | The session ended, the evaluation runs in the background. |
| `COMPLETED` | The result is ready. |
| `EVALUATION_FAILED` | The evaluation failed. The user can retry. |
| `ABANDONED` | The session ended empty (no user message and no board element), by time or by End. No evaluation. |

Transitions: `CREATED` to `IN_PROGRESS` to `EVALUATING` to `COMPLETED`. `EVALUATING` to `EVALUATION_FAILED`, and back to `EVALUATING` on retry. `IN_PROGRESS` to `ABANDONED`, when the time passes or the user clicks End on an empty session.

## Data model (plan)

| Entity | Role | Relation |
|---|---|---|
| `User` | Account and role. | Has many `Session`. |
| `Task` | Task from the catalog. Archived, never deleted. | Has many `Session`. |
| `Session` | One interview: mode, level, language, live notes on or off, status, times, definition version. | Belongs to `User` and `Task`. |
| `SessionPhase` | One phase of a session: order, status, board, end time. | Belongs to `Session`. |
| `Message` | Text from the user or the agent. | Belongs to `SessionPhase`. |
| `Observation` | Live note linked to a criterion. | Belongs to `SessionPhase`. |
| `Requirement` | Planned requirement picked for the session, released during the session. | Belongs to `Session`. Gets its `SessionPhase` (the phase in which it was released) and `releasedAt` when released. |
| `Evaluation` | Session result: overall score, strengths, things to improve. | One per `Session`. |
| `CriterionScore` | Score of one criterion with justification. | Belongs to `Evaluation`. |

- Modes, phases and criteria have no tables. They live in code. The database stores only their keys.
- A task added by the seed has a `seedKey`. Admins can rename tasks, so the seed finds its tasks by this key, not by the title, and never adds a renamed or archived task again.
- The board is one JSON document per `SessionPhase` (React Flow nodes and edges) with a version number. There is no board history in the core scope.

## Redis

Redis has 4 roles:
- Login sessions. They live only in Redis. A login session expires after 7 days without a request; each authenticated request extends it to 7 days again. A set per user (`user-login-sessions:<userId>`) lists the ids of their login sessions, so account delete can end all of them. A login adds its id and drops ids that already expired; each authenticated request adds its id again.
- Login rate limit: one sorted set of attempt times per client IP (`login-attempts:<ip>`), kept for 60 seconds. A Lua script checks and records an attempt in one step.
- Cache: mode list, task lists and progress statistics. An entry is deleted when its data changes. Every entry also expires after 10 minutes. Keys start with `cache:`. Names are in `apps/api/src/cache/cache-keys.ts`; `userCacheKeys(userId)` lists every per-user key, and the account delete removes them. A delete also counts up `<key>:version` (kept 10 minutes); a read stores its value only when that version did not change while it read PostgreSQL, so a read that overlaps a change never stores old data. A change that touches many entries (for example a task change, which changes the task lists of all users) deletes a group in one step: it counts up `<group>:version`, which never expires. Each entry of a group stores the group version it was read under. An entry with an older group version counts as missing and expires within 10 minutes, so a group delete needs no SCAN or KEYS. The API start also deletes the task list and progress groups, because the seed runs before it. Entries: progress (`cache:progress:<userId>`), modes (`cache:modes:<definitionVersion>`), the available tasks of a user (`cache:available-tasks:<userId>`) and the admin task list per query (`cache:admin-tasks:<query>`). Groups: `cache:progress`, `cache:available-tasks`, `cache:admin-tasks`.
- Live session state: board, current phase and deadlines stored as timestamps. An API restart loses nothing. `live-session:<id>` holds the current phase and the deadlines. `live-board:<id>` is a hash with one field per phase id: `{ version, board }`. A Lua script accepts a board only with the next version. The board has its own key, so board writes and the rest of the live state never overwrite each other. The speaker switch has its own key (`live-session:<id>:voice-output`, absent means on); if Redis loses it, the voice is on again. A waiting phase proposal has its own key (`live-session:<id>:phase-proposal`, the id of the proposed phase); an answer takes it with GETDEL, so only one answer can use it. The time of the earliest next proposal after a decline is `live-session:<id>:next-proposal-at`. The expected topics covered so far are a separate set (`live-session-topics:<id>`). They are only a hint: if Redis loses them, the plan starts again from no covered topics. The session end removes `live-session:<id>`, `live-session:<id>:voice-output`, `live-session:<id>:phase-proposal`, `live-session:<id>:next-proposal-at`, `live-board:<id>` and `live-session-topics:<id>`. Account delete removes the same keys and cancels the pending board save, the pending own turn and the last board the harness saw. Every live key also expires 2 days after its last write, so a key that a crash left behind does not stay.

Redis and PostgreSQL never talk to each other directly. The API server moves data between them in 4 situations:

| Situation | Direction | When |
|---|---|---|
| Cache read | PostgreSQL to Redis | The data is not in Redis. The API reads PostgreSQL and stores a copy in Redis. |
| Cache invalidation | Write to PostgreSQL, then delete in Redis | An admin changes a task, a new result appears, or the user creates or deletes a session or deletes the account. |
| Board save | Redis to PostgreSQL | 30 seconds after the first unsaved change, on phase change and at session end. |
| Session resume | PostgreSQL to Redis | The live state is missing in Redis, for example after a restart. |

## Live session data flow (plan)

1. The browser sends board changes, messages, recordings and commands over WebSocket.
2. The gateway converts recordings to text with ElevenLabs. From here on, a recording is handled like a text message.
3. The event goes to the session queue. The harness decides if the agent takes a turn.
4. The harness builds the context and calls OpenAI once.
5. The harness saves the answer through Sessions and publishes events on the event bus. The gateway writes a user message through Sessions and publishes its `message:new` itself, before the harness takes the event; it also publishes `session:status` `IN_PROGRESS` after `session:start`.
6. The gateway sends the events to the browser. If voice is on, it first converts the agent text to audio with ElevenLabs.
7. Messages and live notes go to PostgreSQL immediately. The board goes to PostgreSQL as described in "Redis".
8. After the session, the evaluation runs in the background and saves the result in PostgreSQL.

## Docker

```mermaid
flowchart LR
    B[Browser] -->|":8080"| W[web: nginx]
    W -->|"static files"| B
    W -->|"/api, /socket.io"| A[api: NestJS]
    A --> P[(PostgreSQL)]
    A --> R[(Redis)]
```

- `docker compose up --build` starts 4 containers: `web` (port 8080), `api` (port 3000), `postgres` (port 5432) and `redis` (port 6379).
- `api` publishes port 3000 only on `127.0.0.1`. `api` trusts the last address in `X-Forwarded-For`, which nginx adds (Express `trust proxy` is 1). A client that reached `api` directly could set that header itself and avoid the login limit (spec 001/R10).
- The browser talks only to `web`. nginx in `web` serves the frontend and forwards `/api` and `/socket.io` to `api`. One origin means the login cookie works without CORS.
- nginx compresses text responses with gzip and adds security headers to every response (`apps/web/security-headers.conf`): Content-Security-Policy, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy` and `Permissions-Policy`. `api` does not send `X-Powered-By`.
- `postgres` and `redis` publish their ports only on `127.0.0.1`, for tests and local runs.
- `api` applies pending Prisma migrations when it starts, adds the missing seed tasks and gives the `ADMIN_EMAIL` user the `ADMIN` role (`dist/seed.js`, safe to run many times), then starts the server. This is safe because the core runs one API instance.
- Health check: `GET /api/health` checks PostgreSQL and Redis. Docker Compose starts `web` only after `api` is healthy.
- Both Dockerfiles use the repository root as the build context, because the pnpm workspace has one lockfile.
- `docker-compose.yml` has default database passwords for local development. Every other environment must set them in `.env`.

## CI/CD

One workflow: `.github/workflows/ci-cd.yml`. It runs on every push and every pull request.

```mermaid
flowchart LR
    E[Push or pull request] --> A[api job]
    E --> W[web job]
    E --> D[docker job]
    A --> G{All green and push to main?}
    W --> G
    D --> G
    G -->|Yes| P[publish job]
    G -->|No| S[Stop]
    P --> R[(GitHub Container Registry)]
```

| Job | What it checks | Runs when |
|---|---|---|
| `api` | Lint, typecheck, unit tests. Applies all migrations to an empty database and fails if `schema.prisma` has a change without a migration. Integration tests with real PostgreSQL and Redis (service containers). | Always |
| `web` | Lint, typecheck, tests, production build. | Always |
| `docker` | Builds both images. Starts the whole app with Docker Compose and calls `/` and `/api/health` through `web`. Checks the Content-Security-Policy header and gzip on the JavaScript bundle. | Always |
| `publish` | Builds both images again from the cache and pushes them to GitHub Container Registry. | Push to `main`, after the 3 jobs above pass |

- Images: `ghcr.io/kwiatek47/productlab-api` and `ghcr.io/kwiatek47/productlab-web`. Tags: `latest` and `sha-<commit>`.
- The `publish` job uses the built-in `GITHUB_TOKEN`. The repository needs no secrets.
- A newer push to the same branch cancels the older run. Runs on `main` are never cancelled.
- Decision on 2026-11-24: there is no deployment target in iterations 1 and 2. The app runs only locally with `docker compose up`. CD ends with the images in the registry. The deploy step (T23) is added when the author chooses a target.
- Out of scope: Kubernetes and several environments.

Notes for the `api` tooling:
- NestJS 12 is published only as ES modules. `api` is compiled to CommonJS and loads NestJS with `require`, which Node.js 24 supports. Jest needs the `--experimental-vm-modules` flag for this. The `test` scripts set it.
- Prisma 7 generates the client into `apps/api/src/generated/prisma` (not committed). `build` and `typecheck` run `prisma generate` first.
- The PostgreSQL pool (`apps/api/src/prisma/prisma.service.ts`) has at most 10 connections. A request waits at most 5 seconds for a free connection and then fails. An unused connection closes after 30 seconds.
- Integration test suites run one at a time (`maxWorkers: 1` in `jest.e2e.config.js`). They share one database, and some tests need global state, for example the only-admin test while other suites create admins.

## Fixed rules

- OpenAI and ElevenLabs keys exist only in `api`. The browser never receives them.
- Without `OPENAI_API_KEY`, `api` starts offline and logs a warning: the interviewer always asks the same fixed question in the session language, and the evaluator gives a fixed result marked as offline (score 3 on every criterion, so 50 of 100), so the app works from start to end locally. With the key, `OPENAI_INTERVIEWER_MODEL` and `OPENAI_EVALUATOR_MODEL` are required. Tests always use `FakeLlmClient`.
- Without `ELEVENLABS_API_KEY`, `api` starts with voice off and logs a warning: the full session state has `voiceAvailable: false`, recordings give `VOICE_FAILED`, and no agent audio is made. With the key, `ELEVENLABS_STT_MODEL`, `ELEVENLABS_TTS_MODEL`, `ELEVENLABS_VOICE_PL` and `ELEVENLABS_VOICE_EN` are required. Tests always use `FakeSpeechToText` and `FakeTextToSpeech`.
- The realtime gateway makes the agent audio: it listens to agent `message:new` events on the event bus and sends `agent:audio` after them. The harness only keeps the recording flag (`HarnessService.setRecording`, `isRecording`) and starts no own-initiative turn while the user records.
- Only `api` talks to PostgreSQL and Redis.
- Database access goes only through Prisma. Schema changes go only through Prisma migrations.
- Secrets live in environment variables. The `.env` file is never committed. `.env.example` lists the variables without values.
- The login cookie is `httpOnly`, `Secure` and `SameSite=Lax`.
- Every input from REST and WebSocket is validated. Unknown fields are rejected.
- A session that belongs to another user returns 404.

## Scaling path

The core runs one API instance. These interfaces allow a later change without touching the harness:

| Interface | Core implementation | Later |
|---|---|---|
| `LlmClient` | OpenAI | Other provider, mock in tests |
| `SpeechToText`, `TextToSpeech` | ElevenLabs | Other provider, mock in tests |
| `SessionStateStore` | Redis | No change |
| `EventQueue` | In process memory | Redis, for several API instances |
| `Timers` (session clock, board save, own turns) | In process memory, session deadlines rebuilt from Redis at start | One owner per session, for several API instances |
| `Cache` | Redis | No change |

## Open technical decisions

The author decides these. Do not assume an answer. Record the decision in this file.

- None at the moment.

## Decision log

| Date | Decision |
|---|---|
| 2026-11-24 | The evaluator does not see the interviewer's live notes. The result stays independent. A live note may disagree with the result; this is accepted. |
| 2026-11-24 | Login sessions in Redis live 7 days and are extended on each authenticated request. |
| 2026-11-24 | Passwords are hashed with argon2. A password has 8 to 72 characters. |
| 2026-11-24 | The login limit counts the client IP from `X-Forwarded-For` set by `web` (nginx). A value sent by the client is not trusted. |
| 2026-11-24 | Libraries accepted by the author: `@node-rs/argon2` (password hashing), `class-validator` and `class-transformer` (input validation), `@nestjs/websockets`, `@nestjs/platform-socket.io`, `socket.io` and `socket.io-client` (WebSocket). |
| 2026-11-24 | `web` uses React Router for URL routes. |
| 2026-11-24 | No deployment target in iterations 1 and 2. Everything runs locally with `docker compose up`. T23 (deploy step) waits until the author chooses a target. |
| 2026-11-24 | The choice of AI models (T02) is deferred. The trial with real AI (T24) waits for it and no longer blocks T25. |
| 2026-11-25 | AI models (T02): interviewer `gpt-6-luna`, evaluator `gpt-6.2-sol` (OpenAI); speech to text `scribe_v3`, text to speech `eleven_flash_v2_5` (ElevenLabs), with one Polish and one English voice. The names and voice ids live only in the local `.env`. The voice ids are not recorded here. |
| 2026-11-25 | NFR2 is p95 under 6 s, not 5 s. The T24 trial measured p95 5.8 s for the first text reply; the time is the interviewer model call. |
| 2026-11-25 | NFR17 counts only the OpenAI cost of a session. The ElevenLabs voice cost is not counted. In the T24 trial OpenAI cost 0.008 to 0.025 USD per session; voice on every agent message cost up to 0.15 USD in 25 minutes. |
