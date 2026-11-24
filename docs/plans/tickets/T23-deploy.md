---
id: T23
title: Deploy step in CD
type: HITL
status: todo
iteration: -
wave: 2
group: W2-A
blocked_by: [T01, T03]
specs: []
stories: []
integration: ""
---

# T23: Deploy step in CD

Deferred on 2026-11-24: the author decided that there is no deployment target in iterations 1 and 2 (T03). This ticket is HITL until the author chooses a target. It does not block T25.

## Goal

Every change on `main` that passes CI is deployed to the target chosen in T03, and the app is reachable at its address.

## Scope

- Configuration, no spec (CLAUDE.md, "How to work", rule 1).
- A deploy job in GitHub Actions after the image push, secrets in GitHub secrets, Prisma migrations run before the new `api` starts.
- `docs/architecture.md`, "CI/CD": the deploy step and how to roll back.

## Out of scope

- Kubernetes and several environments.

## Acceptance criteria

- [ ] D1: A merge to `main` runs the deploy job, and the health page at the public address shows API, database and Redis as working.
- [ ] D2: No secret is in the repository or in the workflow logs.
- [ ] D3: `docs/architecture.md` describes the deploy step and the rollback.

## Test boundaries

- The workflow run itself and a request to the health page.

## Files and hotspots

- `.github/workflows/`, `docs/architecture.md`.

## Handoff

Filled by `/handoff` when the ticket is implemented.
