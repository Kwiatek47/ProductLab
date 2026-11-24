---
id: T03
title: Choose deployment target
type: HITL
status: done
iteration: -
wave: 0
group: W0-B
blocked_by: []
specs: []
stories: []
integration: ""
---

# T03: Choose deployment target

## Goal

The author chooses where the app runs outside a laptop. This closes the second item of "Open technical decisions" in `docs/architecture.md` and unblocks the deploy step (T23).

## Scope

The target must run the 4 Docker services (`web`, `api`, PostgreSQL, Redis) or offer managed PostgreSQL and Redis, accept images from GitHub Container Registry, and fit the course budget. Kubernetes and several environments are out of scope (architecture.md, "CI/CD").

Claude can compare options (a virtual server with `docker compose`, or a platform that runs containers) on request.

## Out of scope

- The deploy workflow itself (T23).

## Acceptance criteria

- [x] H1: `docs/architecture.md` records the target, how secrets reach it, and the expected monthly cost, and no longer lists the deployment target as open.

## Test boundaries

- None. This ticket is a decision.

## Files and hotspots

- `docs/architecture.md`.

## Handoff

- Date: 2026-11-24
- State: done. The author decided: there is no deployment target in iterations 1 and 2. Everything runs locally with `docker compose up`.
- Recorded in `docs/architecture.md` ("CI/CD" and the decision log). The item is removed from "Open technical decisions".
- Consequence: T23 (deploy step) is deferred and no longer blocks T25. It needs a new decision on a target before it starts.
