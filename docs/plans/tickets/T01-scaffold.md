---
id: T01
title: Scaffold, Docker and CI
type: AFK
status: done
iteration: 1
wave: 0
group: W0-A
blocked_by: []
specs: []
stories: []
integration: ""
---

# T01: Scaffold, Docker and CI

## Goal

`docker compose up` starts `web`, `api`, PostgreSQL and Redis. The web page shows that the API, the database and Redis answer. CI runs lint, typecheck, tests and the Docker build on every push.

## Scope

- Foundation for the tracer bullet. No spec: CLAUDE.md says configuration needs none.
- pnpm workspace with `apps/api` (NestJS, TypeScript `strict`, Jest, ESLint) and `apps/web` (Vite, React, TypeScript `strict`, Tailwind CSS, Vitest, ESLint).
- Prisma in `apps/api` with a connection to PostgreSQL, and a Redis client.
- `GET /api/health`: status of the API, PostgreSQL and Redis. A web page shows it. The Vite dev server proxies `/api` and the WebSocket path to `api`.
- `docker-compose.yml` with `web`, `api`, `postgres`, `redis`; a Dockerfile per app; `.env.example`.
- `.github/workflows/ci.yml`: install, lint, typecheck, tests with PostgreSQL and Redis service containers, Docker image build. On `main`, push the images to GitHub Container Registry.
- Fill the "Commands" table in `CLAUDE.md` and delete the paragraph above it, as `CLAUDE.md` asks.

## Out of scope

- Any domain model or login (T04).
- The deploy step (T23).

## Acceptance criteria

- [ ] F1: From a clean clone with `.env` copied from `.env.example`, `docker compose up` starts 4 services, and the web page shows API, database and Redis as working.
- [ ] F2: Tests, typecheck and lint pass in both apps, each with one sample test.
- [ ] F3: The CI workflow passes on a pushed branch, including the image build. On `main` it pushes both images to `ghcr.io`.
- [ ] F4: Both apps compile in `strict` mode, and lint rejects `any`.
- [ ] F5: The `CLAUDE.md` commands table has the exact commands, including a single test and a Prisma migration.

## Test boundaries

- `GET /api/health` through supertest with real PostgreSQL and Redis.
- The health page through Vitest and React Testing Library.

## Files and hotspots

- Root `package.json`, `pnpm-workspace.yaml`, `docker-compose.yml`, `.github/workflows/`, `apps/*` scaffolds, `CLAUDE.md` commands table.

## Handoff

- Date: 2026-11-24
- Branch: merged into `main` as pull request #1 (`e4e0ab9`), before this plan existed.
- State: done. The work differs from the scope above in one point: nginx in the `web` image serves the frontend and forwards `/api` and `/socket.io` (approved by the author, see `docs/architecture.md`, "Docker").

### Behaviour
- `docker compose up --build` starts `web` (port 8080), `api`, PostgreSQL and Redis. `GET /api/health` reports database and Redis.

### Verification
- CI workflow `.github/workflows/ci-cd.yml` (jobs `api`, `web`, `docker` with a Compose smoke test, `publish` to GHCR on `main`) is described in `docs/architecture.md`, "CI/CD".
- Commands are in the `CLAUDE.md` table.

### For the next agents
- Test tools in use: Jest and supertest in `api`, Vitest, React Testing Library and jsdom in `web`.
- Prisma client is generated into `apps/api/src/generated/prisma`. NestJS 12 is ES modules only; see the notes in `docs/architecture.md`, "CI/CD".
