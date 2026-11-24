---
id: T21
title: Cache for modes and task lists
type: AFK
status: in-progress
iteration: 2
wave: 5
group: W5-A
blocked_by: [T09, T10, T18]
specs: ["002"]
stories: ["002/US1", "002/US2"]
integration: ""
---

# T21: Cache for modes and task lists

## Goal

Catalog reads come from Redis and stay correct: an entry disappears when its data changes and expires after 10 minutes.

## Scope

- Spec requirements: `002/R9`.
- api: cache `GET /api/modes`, the admin task list and each user's available task list with the `Cache` interface from T18; invalidate on task create, edit, archive and restore, and on a new result of that user.

## Out of scope

- Progress cache (done in T18).

## Acceptance criteria

- [ ] `002/A9`: Second available-task call within 10 minutes comes from Redis; after a task edit or a new result of that user, from PostgreSQL.

## Test boundaries

- Through supertest with real PostgreSQL and Redis; check the source with a spy on the repository.

## Files and hotspots

- `apps/api/src/catalog`, `apps/api/src/evaluation` (invalidation on a new result).

## Handoff

Filled by `/handoff` when the ticket is implemented.
