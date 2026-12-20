# ProductLab

A web platform for practising job interviews. The user solves a task on a whiteboard, and an AI agent runs the interview and scores the session. Course project for Internet Programming. Author and only decision maker: Antoni Kwiatek.

## Context

The two files below load in every session. They are the source of truth. Do not repeat their content in this file.

- What we build: @docs/product.md
- How we build it: @docs/architecture.md

Read the other documents when you need them:

- `docs/requirements.md`: functional (FR) and non-functional (NFR) requirements.
- `docs/api.md`: REST and WebSocket contracts.
- `docs/specs/README.md`: how to write specs. Template: `docs/specs/_template.md`.
- `docs/plans/README.md`: how to write implementation plans.
- `.claude/README.md`: how Claude Code is configured in this repository.

## Commands

Run them from the repository root. Node version: `.nvmrc`. Package manager: pnpm (version in `package.json`, enable it with `corepack enable`).

| Purpose | Command |
|---|---|
| Install dependencies | `pnpm install` |
| Run the whole app in Docker (http://localhost:8080) | `docker compose up --build` |
| Only PostgreSQL and Redis, for tests and local runs | `docker compose up -d postgres redis` |
| Tests (all apps) | `pnpm test` |
| Integration tests of `api` (need PostgreSQL and Redis) | `DATABASE_URL=postgresql://productlab:productlab@localhost:5432/productlab REDIS_URL=redis://localhost:6379 pnpm --filter api test:e2e` |
| Single test | `pnpm --filter api test -- health.controller` or `pnpm --filter web test -- App` |
| Typecheck | `pnpm typecheck` |
| Lint | `pnpm lint` |
| Add the seed tasks and the first admin (after `pnpm --filter api build`, safe to repeat; the `ADMIN_EMAIL` user must be registered) | `DATABASE_URL=... ADMIN_EMAIL=... pnpm --filter api seed` |
| New Prisma migration | `DATABASE_URL=... pnpm --filter api prisma:migrate --name <name>` |
| Check that every schema change has a migration | `DATABASE_URL=... pnpm --filter api prisma:check` |

CI/CD: `.github/workflows/ci-cd.yml`, described in `docs/architecture.md`.

## How to work

1. Do not implement a feature without a spec with status `approved` in `docs/specs/`. Write the spec first, following `docs/specs/README.md`. Bug fixes and configuration changes do not need a spec.
2. Save specs only in `docs/specs/` and plans only in `docs/plans/`. This applies even when a skill or plugin suggests another location.
3. The author decides the items in "Open product decisions" (`docs/product.md`) and "Open technical decisions" (`docs/architecture.md`). Ask the author. After the decision, remove the item from the list and record the result in the same file.
4. After every code change, run the tests, typecheck and lint for the changed app. Show the output. Do not report work as done without it.
5. When the code starts to differ from `docs/architecture.md` or `docs/api.md`, fix the document in the same change.

## Conventions

- Code, identifiers, comments, commit messages and all documentation are in English. Write documentation in plain English with short sentences. The only exception is `docs/defense/` (course defense materials), which is in Polish (decided 2026-12-20).
- TypeScript runs in `strict` mode. Do not use `any`.
- Commit messages follow Conventional Commits, for example `feat(api): add session gateway`.
- Rules for `apps/web` and `apps/api` are in `.claude/rules/`. They load automatically when you work with files in those folders.

## Maintaining this file

Keep this file under 200 lines. Add only what the code does not show. When the author corrects the same behaviour a second time, add a rule: a general one here, a folder-specific one in `.claude/rules/`.
