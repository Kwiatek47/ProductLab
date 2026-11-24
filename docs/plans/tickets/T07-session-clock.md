---
id: T07
title: Session clock, end and resume
type: AFK
status: todo
iteration: 1
wave: 2
group: W2-B
blocked_by: [T05]
specs: ["005"]
stories: ["005/US6", "005/US7"]
integration: ""
---

# T07: Session clock, end and resume

## Goal

The session has a hard time limit with a warning, the user can end it, an empty session is abandoned, and a refresh, a lost connection or an API restart never stops the clock.

## Scope

- Spec requirements: `005/R15` to `005/R18`.
- api: deadline timers rebuilt from Redis timestamps, `timer:warning`, end by deadline and by `session:end`, `EVALUATING` or `ABANDONED`, `session:status`, rebuilding timers after a restart.
- web: header with phase clock, session clock and "Zakończ"; warning banner and orange clock (state 2.5); thinking dots with Send disabled; reconnect banner with disabled actions (state 2.4); confirmation dialog (state 3.1); after the end, a simple placeholder until T12 adds the result states.

## Out of scope

- Phase timer and phase changes (T14). Evaluation and result screens (T12).

## Acceptance criteria

- [ ] `005/A11`: `timer:warning` 5 minutes before the deadline; deadline gives `EVALUATING`; empty session gives `ABANDONED`; `session:end` ends the session.
- [ ] `005/A12`: After an API restart in a test, deadline and timers are rebuilt from Redis.
- [ ] `005/A15`: Manual: refresh and a cut network resume the session with the clock running.
- [ ] `005/A20`: Manual: state 2.5 and state 3.1 behave as described.

## Test boundaries

- Timers through the harness with a fake clock.
- Restart: create a new Nest app instance in the test against the same Redis.
- Gateway events through `socket.io-client`.

## Files and hotspots

- `apps/api/src/harness` (timers), `apps/api/src/sessions` (status changes), session screen header in `apps/web`.
- Shares files with T06 and T08. Merge after T06.
- Spec 005 has an open question about ending an empty session by hand. It must be answered before the spec is approved.

## Handoff

Filled by `/handoff` when the ticket is implemented.
