# ProductLab: architecture

This file is the source of truth for HOW we build. WHAT we build is in [product.md](product.md). The API contracts are in [api.md](api.md).

Status on 2026-11-23: the repository has no application code yet. Sections marked "plan" describe the target. Update this file when the code starts to differ from it.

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

Do not add technology outside this table without the author's approval. The stack is part of the registered project topic.

## Repository layout (plan)

```
apps/
  web/        frontend: React, React Flow, Tailwind CSS
  api/        backend: NestJS, Socket.IO, Prisma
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
| Realtime gateway | Entry | One Socket.IO connection per live session. Converts voice to text and agent text to voice through the voice client. |
| Guards and pipes | Entry | Authentication, ownership and role checks, input validation, one error format. Used by REST and WebSocket. |
| Auth and users | Domain | Register, login, logout, profile, account delete, roles. |
| Catalog | Domain | Mode and phase definitions from code. Tasks from the database. Random task choice. |
| Sessions | Domain | Session creation, status, ownership, history, delete. Reads and writes everything a session produces, including live state. |
| Harness | Domain | Runs the live interview. See "Agent harness". |
| Evaluation | Domain | Final score in the background, retry after failure. |
| Progress | Domain | User statistics calculated from results. Read only. |
| Event bus | Domain | Internal events from harness and evaluation to the gateway. |
| Prisma | Integration | The only access to PostgreSQL. One connection pool. |
| Redis client | Integration | Login sessions, cache, live session state. |
| LLM client | Integration | The only code that knows OpenAI. |
| Voice client | Integration | The only code that knows ElevenLabs. |

## Module dependencies

| From | To | Why |
|---|---|---|
| REST controllers | Auth and users, Catalog, Sessions, Evaluation, Progress | Resource handling |
| Realtime gateway | Sessions | Check that the session belongs to the user |
| Realtime gateway | Voice client | Recording to text, agent answer to audio |
| Realtime gateway | Harness | Every event goes to the session queue |
| Sessions | Catalog | Random task and phase list when a session is created |
| Harness | Catalog, Sessions, LLM client | Phase definition, state read and write, agent turn |
| Harness | Evaluation | Start the evaluation after the session ends |
| Evaluation | Sessions, Catalog, LLM client | Session data, criteria, evaluation call |
| Harness, Evaluation | Event bus, then Realtime gateway | Outgoing events to the browser |
| Auth and users, Catalog, Sessions, Evaluation, Progress | Prisma | Permanent data |
| Auth and users, Catalog, Sessions, Progress | Redis client | Login sessions, cache, live state |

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
| Interviewer | AI, 1 call per turn | Returns one structured answer: `say` (text for the user, may be empty), `notes` (live notes), `coveredTopics`, `requestPhaseChange`. Code and the user decide if the phase really changes. |
| Evaluator | AI, 1 call per session | Runs after the session. Scores each criterion from the conversation and the boards. It does not see the live notes. Code calculates the overall score. |

**Triggers.** A user message, a board change (grouped 10 seconds after the last change), silence (60 seconds) and the phase timer go to the session queue. The agent speaks on its own at most once every 20 seconds and never while the user is recording. The agent always answers a question from the user.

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
| `ABANDONED` | The time passed and the session was empty. No evaluation. |

Transitions: `CREATED` to `IN_PROGRESS` to `EVALUATING` to `COMPLETED`. `EVALUATING` to `EVALUATION_FAILED`, and back to `EVALUATING` on retry. `IN_PROGRESS` to `ABANDONED`.

## Data model (plan)

| Entity | Role | Relation |
|---|---|---|
| `User` | Account and role. | Has many `Session`. |
| `Task` | Task from the catalog. Archived, never deleted. | Has many `Session`. |
| `Session` | One interview: mode, level, language, live notes on or off, status, times, definition version. | Belongs to `User` and `Task`. |
| `SessionPhase` | One phase of a session: order, status, board, end time. | Belongs to `Session`. |
| `Message` | Text from the user or the agent. | Belongs to `SessionPhase`. |
| `Observation` | Live note linked to a criterion. | Belongs to `SessionPhase`. |
| `Requirement` | Requirement from the task or released during the session. | Belongs to `SessionPhase`. |
| `Evaluation` | Session result: overall score, strengths, things to improve. | One per `Session`. |
| `CriterionScore` | Score of one criterion with justification. | Belongs to `Evaluation`. |

- Modes, phases and criteria have no tables. They live in code. The database stores only their keys.
- The board is one JSON document per `SessionPhase` (React Flow nodes and edges) with a version number. There is no board history in the core scope.

## Redis

Redis has 3 roles:
- Login sessions. They live only in Redis.
- Cache: mode list, task lists and progress statistics. An entry is deleted when its data changes. Every entry also expires after 10 minutes.
- Live session state: board, current phase and deadlines stored as timestamps. An API restart loses nothing.

Redis and PostgreSQL never talk to each other directly. The API server moves data between them in 4 situations:

| Situation | Direction | When |
|---|---|---|
| Cache read | PostgreSQL to Redis | The data is not in Redis. The API reads PostgreSQL and stores a copy in Redis. |
| Cache invalidation | Write to PostgreSQL, then delete in Redis | An admin changes a task or a new result appears. |
| Board save | Redis to PostgreSQL | Every 30 seconds, on phase change and at session end. |
| Session resume | PostgreSQL to Redis | The live state is missing in Redis, for example after a restart. |

## Live session data flow (plan)

1. The browser sends board changes, messages, recordings and commands over WebSocket.
2. The gateway converts recordings to text with ElevenLabs. From here on, a recording is handled like a text message.
3. The event goes to the session queue. The harness decides if the agent takes a turn.
4. The harness builds the context and calls OpenAI once.
5. The harness saves the answer through Sessions and publishes events on the event bus.
6. The gateway sends the events to the browser. If voice is on, it first converts the agent text to audio with ElevenLabs.
7. Messages and live notes go to PostgreSQL immediately. The board goes to PostgreSQL as described in "Redis".
8. After the session, the evaluation runs in the background and saves the result in PostgreSQL.

## CI/CD

- CI runs on GitHub Actions on every push and pull request: lint, typecheck, tests and Docker image build.
- Integration tests use real PostgreSQL and Redis as service containers in GitHub Actions.
- CD runs on every change to `main`: the Docker images are pushed to GitHub Container Registry.
- The deploy step is added after the deployment target is chosen.
- Out of scope: Kubernetes and several environments.

## Fixed rules

- OpenAI and ElevenLabs keys exist only in `api`. The browser never receives them.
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
| `Cache` | Redis | No change |

## Open technical decisions

The author decides these. Do not assume an answer. Record the decision in this file.

- OpenAI and ElevenLabs models. Ticket T02 in the execution plan.
- Deployment target. Ticket T03 in the execution plan.

## Decision log

| Date | Decision |
|---|---|
| 2026-11-24 | The evaluator does not see the interviewer's live notes. The result stays independent. A live note may disagree with the result; this is accepted. |
