---
id: T18
title: Progress view
type: AFK
status: in-progress
iteration: 2
wave: 4
group: W4-A
blocked_by: [T09, T12]
specs: ["008"]
stories: ["008/US4"]
integration: ""
---

# T18: Progress view

## Goal

The user sees their progress: sessions, average score, solved tasks, points since the first session, and each criterion over time.

## Scope

- Spec requirements: `008/R4`, `008/R5`.
- api: `progress` module, `GET /api/progress`, the `Cache` interface in Redis (architecture.md, "Scaling path"), per-user progress cache deleted on a new result or a session delete.
- web: tab "Postępy" on the home page with tiles and the criteria chart. Draw the chart with plain SVG and Tailwind; a chart library needs the author's approval.

## Out of scope

- Caching of modes and task lists (T21).

## Acceptance criteria

- [ ] `008/A4`: Results 58, 71, 66 give 3 sessions, average 65, change +8, score lists per criterion.
- [ ] `008/A5`: Second call within 10 minutes comes from Redis; after a new result or delete, from PostgreSQL.
- [ ] `008/A8`: Manual: tiles and chart match the API values.

## Test boundaries

- Progress calculation as a unit test; endpoint and cache through supertest with real PostgreSQL and Redis.

## Files and hotspots

- New `apps/api/src/progress` and `apps/api/src/cache`, home page tabs in `apps/web` (also changed by T13).

## Handoff

Filled by `/handoff` when the ticket is implemented.
