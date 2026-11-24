---
id: T06
title: System design board with autosave
type: AFK
status: in-progress
iteration: 1
wave: 2
group: W2-A
blocked_by: [T05]
specs: ["004", "005"]
stories: ["004/US1", "004/US2", "005/US2"]
integration: ""
---

# T06: System design board with autosave

## Goal

During a System Design session the user draws components and connections, the agent reacts to the board, and the board survives a refresh and a restart.

## Scope

- Spec requirements: `004/R1` to `004/R7`, `004/R9`, `005/R5`, `005/R7` (board change trigger, 20 s spacing of own turns, user message always answered), `005/R8` (board text in the context).
- api: board validation and `board:update` in the gateway, board live state in Redis, save to PostgreSQL every 30 s, load from PostgreSQL on resume, board translator in the harness, board change trigger.
- web: palette and React Flow board in the session screen (artboard "3. Sesja"), System Design palette, add, edit, delete, connect with label, sync 0.5 s after the last change, reload on `STALE_BOARD_VERSION`.

## Out of scope

- Product sense and UI palettes, save on phase change and session end (T14). Phone read-only view (T22).

## Acceptance criteria

- [ ] `004/A1`: Valid `board:update` version 1 is acknowledged and returned by `session:join`.
- [ ] `004/A2`: Same version twice gives `STALE_BOARD_VERSION`.
- [ ] `004/A3`: Wrong type, edge to missing node or 101 nodes give `VALIDATION_FAILED`.
- [ ] `004/A4`: Update for a past phase or ended session gives `INVALID_STATE`.
- [ ] `004/A5`: With a fake clock, a changed board is in PostgreSQL after 30 s.
- [ ] `004/A6`: Without Redis live state, `session:join` returns the board from PostgreSQL.
- [ ] `004/A7`: A full agent turn leaves the board version unchanged.
- [ ] `004/A8`: Manual: every System Design element, edit, connect, delete, refresh keeps the board.
- [ ] `005/A5`: Board translator unit tests, move-only change gives no change line.
- [ ] `005/A6`: Board change triggers a turn after 10 s; own turns 20 s apart; user message always answered.

## Test boundaries

- Board translator and triggers: pure unit tests with a fake clock.
- `board:update` through `socket.io-client`, real Redis and PostgreSQL.
- Board component behaviour through Vitest.

## Files and hotspots

- `apps/api/src/realtime` (new event), `apps/api/src/harness` (translator, trigger), `apps/api/src/sessions` (board store), session screen in `apps/web`.
- Shares the harness and the session screen with T07 and T08. Merge T06 first.

## Handoff

Filled by `/handoff` when the ticket is implemented.
