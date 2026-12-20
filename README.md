# ProductLab

[![CI/CD](https://github.com/Kwiatek47/ProductLab/actions/workflows/ci-cd.yml/badge.svg)](https://github.com/Kwiatek47/ProductLab/actions/workflows/ci-cd.yml)

ProductLab is a web platform for practising product and system design job interviews. The user solves a task on a whiteboard. An AI interviewer asks questions, reacts to changes on the board and adds new requirements during the session. At the end, a separate AI evaluator scores the session on fixed criteria and the user gets a result with feedback.

Course project for Internet Programming (Programowanie w Internecie). Author: Antoni Kwiatek.

## Run the app

You need Docker with Docker Compose. Nothing else.

```bash
docker compose up --build
```

Open http://localhost:8080 in Chrome or Firefox. Use `localhost`, not a LAN address: the login cookie has the `Secure` flag, and browsers accept it over plain HTTP only on `localhost`.

The command starts 4 containers: `web` (nginx with the built React app, port 8080), `api` (NestJS, port 3000, reachable only from this computer), `postgres` and `redis`. At start, `api` applies the database migrations and adds the seed tasks.

### Without API keys (offline mode)

The app works from start to end without any keys:

- The interviewer always asks the same fixed question in the session language.
- The evaluator gives a fixed result marked as offline: score 3 on every criterion, 50 of 100.
- Voice is off. The conversation works by text.

### With API keys

Copy `.env.example` to `.env` and fill in the OpenAI and ElevenLabs values. Each variable is described in `.env.example`. Never commit `.env`.

### First admin

1. Register an account in the app.
2. Set `ADMIN_EMAIL=<that email>` in `.env`.
3. Run `docker compose up -d api`. The seed at start gives that user the `ADMIN` role.
4. Reload the page. The home page shows "Panel admina".

## What the app does

| Feature | Where to see it |
|---|---|
| Register, log in, log out, edit profile, delete account | Login page, profile button (avatar) on the home page |
| Task list with filters, own status and best score; random task (quick start) | Home page: "Zadania", "Szybki start" |
| 3 interview modes (Product Decomposition, Product Sense, System Design), 3 levels, Polish or English | Session form |
| Live session: whiteboard per phase, text and voice conversation, new requirements, live notes, phase changes, clocks | Session page |
| Background evaluation, result with 1-5 scores per criterion and a 0-100 overall score, retry after a failure | Session page after "Zakończ", history |
| History, session details, progress chart | Home page: "Historia", "Postępy" |
| Admin: task catalog and user roles | "Panel admina" |
| Phone layout: setup, history and results work fully; the session board is read-only | Any page below 768 px |

## Tests and checks

Node.js 24 (`.nvmrc`) and pnpm (`corepack enable`) are needed only for development.

```bash
pnpm install
```

```bash
pnpm test
```

```bash
pnpm typecheck
```

```bash
pnpm lint
```

The `api` integration tests need PostgreSQL and Redis:

```bash
docker compose up -d postgres redis
```

```bash
DATABASE_URL=postgresql://productlab:productlab@localhost:5432/productlab REDIS_URL=redis://localhost:6379 pnpm --filter api test:e2e
```

GitHub Actions (`.github/workflows/ci-cd.yml`) runs lint, typecheck, unit tests, integration tests with real PostgreSQL and Redis, a check that every schema change has a migration, the production build, and a smoke test of the whole app in Docker. On `main` it then publishes both images to GitHub Container Registry.

## How it is built

| Layer | Technology |
|---|---|
| Frontend | React, TypeScript, React Flow, Tailwind CSS, Vite, React Router |
| Backend | Node.js, NestJS, Socket.IO |
| Data | PostgreSQL with Prisma, Redis |
| AI | OpenAI API (interviewer and evaluator), ElevenLabs (speech to text, text to speech) |
| Delivery | Docker Compose, GitHub Actions, GitHub Container Registry |

Design choices that are specific to this project:

- Code controls the interview, the AI only talks. A session queue, an interview plan and timers decide when the agent speaks, when a new requirement is released and when the next phase is proposed (`apps/api/src/harness/`).
- The board goes to the AI as short text, not as an image: elements, connections and the changes since the last turn (`apps/api/src/harness/board-translator.ts`).
- Every AI answer must match a JSON schema (OpenAI structured outputs). An invalid answer is retried once, then a fixed fallback is used.
- The evaluation is a separate AI call after the session, with a rubric per phase. Code calculates the overall score from the criterion scores.
- Live session state lives in Redis, so a page refresh or an API restart loses nothing. Board writes use a version check in a Lua script.
- Cache in Redis with versioned invalidation, so a read that overlaps a change never stores old data.

## Documentation

| Document | Content |
|---|---|
| [docs/product.md](docs/product.md) | What we build: modes, rules, scope, glossary |
| [docs/architecture.md](docs/architecture.md) | How we build it: modules, agent harness, Redis, Docker, CI/CD, decisions |
| [docs/api.md](docs/api.md) | REST and WebSocket contracts |
| [docs/requirements.md](docs/requirements.md) | Functional and non-functional requirements |
| [docs/specs/](docs/specs/README.md) | One spec per feature, with acceptance criteria |
| [docs/plans/](docs/plans/execution-plan.md) | Execution plan, tickets, trial and verification reports |
| [docs/diagrams/productlab.drawio](docs/diagrams/productlab.drawio) | System, backend and agent harness diagrams (open in app.diagrams.net) |
| [docs/defense/](docs/defense/README.md) | Course defense: grading audit, demo script, slides, questions (in Polish) |
| [.claude/README.md](.claude/README.md) | The AI-assisted delivery workflow (Claude Code skills) used to build the project |
