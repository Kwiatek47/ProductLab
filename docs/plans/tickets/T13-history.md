---
id: T13
title: Session history
type: AFK
status: in-progress
iteration: 1
wave: 4
group: W4-A
blocked_by: [T09, T12]
specs: ["008"]
stories: ["008/US1", "008/US2", "008/US3"]
integration: "I1 MVP end to end"
---

# T13: Session history

## Goal

The user sees all their sessions with status and score, opens a past session with its result, conversation and boards, and deletes a session. This closes iteration 1.

## Scope

- Spec requirements: `008/R1`, `008/R2`, `008/R3`, `008/R6`.
- api: `GET /api/sessions` with pagination and status filter, `GET /api/sessions/:id` details, `DELETE /api/sessions/:id` for ended sessions.
- web: tab "Historia" on the home page with every status label from the design, details view with read-only boards per phase, delete with confirmation, live update of items in `EVALUATING`.

## Out of scope

- "Ponów" action (T16). Progress (T18).

## Acceptance criteria

- [ ] `008/A1`: List returns own sessions, newest first, paginated, with status filter.
- [ ] `008/A2`: Details of own session without hidden notes; 404 for another user's session.
- [ ] `008/A3`: Delete of an ended session returns 204; of an `IN_PROGRESS` session, 409.
- [ ] `008/A6`: Manual: every status label, opening the result, conversation and boards.
- [ ] `008/A7`: Manual: delete after confirmation removes the item.

## Test boundaries

- Endpoints through supertest with real PostgreSQL, two users.
- History tab through Vitest with a mocked API.

## Files and hotspots

- `apps/api/src/sessions` (read and delete), home page tabs in `apps/web`. T18 also adds a home tab.

## Integration point I1: MVP end to end

After merge, the coordinator runs the full iteration 1 flow in the real app: register, log in, start a System Design session, draw, talk by text, receive a requirement and live notes, end, see the result, find it in history, refresh during a session. T08 must be merged first; if it is not, run the flow when it is.

## Handoff

Filled by `/handoff` when the ticket is implemented.
