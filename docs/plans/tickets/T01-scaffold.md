---
id: T01
title: Scaffold, Docker and CI
type: AFK
status: todo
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
- The health page through Vitest.
- A new test library beyond Jest, supertest (part of the Nest scaffold) and Vitest needs the author's approval. Ask before adding React Testing Library.

## Files and hotspots

- Root `package.json`, `pnpm-workspace.yaml`, `docker-compose.yml`, `.github/workflows/`, `apps/*` scaffolds, `CLAUDE.md` commands table.

## Handoff

Filled by `/handoff` when the ticket is implemented.
