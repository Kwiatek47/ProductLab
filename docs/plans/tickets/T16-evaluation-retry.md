---
id: T16
title: Evaluation retry
type: AFK
status: in-progress
iteration: 2
wave: 5
group: W5-A
blocked_by: [T12, T13]
specs: ["007"]
stories: ["007/US3"]
integration: ""
---

# T16: Evaluation retry

## Goal

When an evaluation fails, the user retries it from the failed state or from history, and gets the result without losing any work.

## Scope

- Spec requirements: `007/R8`.
- api: `POST /api/sessions/:id/evaluation` with 202 and 409.
- web: "Oceń ponownie" in state 3.4 and "Ponów" in the history list.

## Out of scope

- Admin retry of other users' evaluations (dropped by the author).

## Acceptance criteria

- [ ] `007/A6`: `POST` on `EVALUATION_FAILED` returns 202 and leads to `COMPLETED`; on `COMPLETED`, 409.
- [ ] `007/A10`: Manual: with a fake LLM that fails twice, state 3.4 appears and "Oceń ponownie" leads to 3.3.

## Test boundaries

- Endpoint through supertest with a fake `LlmClient` and real PostgreSQL.

## Files and hotspots

- `apps/api/src/evaluation`, state 3.4 and the history tab in `apps/web`.

## Handoff

Filled by `/handoff` when the ticket is implemented.
