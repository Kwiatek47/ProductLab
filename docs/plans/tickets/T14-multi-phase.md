---
id: T14
title: Multi-phase modes and phase change
type: AFK
status: in-progress
iteration: 2
wave: 3
group: W3-B
blocked_by: [T06, T07, T08]
specs: ["002", "004", "005"]
stories: ["005/US5", "004/US1"]
integration: ""
---

# T14: Multi-phase modes and phase change

## Goal

The user practises Product Sense and Product Decomposition. Each phase has its own board and palette, the agent proposes the next phase, and the user confirms it.

## Scope

- Spec requirements: `002/R1` and `002/R4` for all modes, `004/R2` (Product sense and UI palettes, blocks in screens), `004/R6` (save on phase change and session end), `005/R7` (silence trigger, phase timer trigger), `005/R8` (boards of earlier phases in the context), `005/R13`, `005/R14`.
- api: Product sense and UI phase definitions, Product Sense and Product Decomposition modes, seed tasks for them, `phase:proposed`, `phase:respond`, `phase:changed`, silence trigger.
- web: phase stepper in the header, proposal card (state 2.3), both new palettes, blocks inside a UI screen.

## Out of scope

- Voice (T15).

## Acceptance criteria

- [ ] `004/A9`: Manual: Product sense and UI palettes, including blocks inside a screen.
- [ ] `004/A11`: Board is in PostgreSQL right after a phase change and after the session ends.
- [ ] `005/A10`: Phase timer or `requestPhaseChange` proposes; accept changes the phase and saves the board; decline waits 3 minutes; no proposal in the last phase.
- [ ] `005/A13`: Coverage of the board translator and the interview plan is at least 80%.
- [ ] `005/A16`: Manual: state 2.3 in Product Decomposition, both buttons work.
- [ ] `005/A18`: 60 s of silence triggers an agent turn.

## Test boundaries

- Phase logic and triggers in the harness with a fake clock.
- Phase events through `socket.io-client`.
- Palettes through Vitest.

## Files and hotspots

- `apps/api/src/catalog` (definitions, seed), `apps/api/src/harness`, `apps/api/src/realtime`, session screen in `apps/web`. Runs alone in its group because it touches the same harness and screen files as T12.

## Handoff

Filled by `/handoff` when the ticket is implemented.
