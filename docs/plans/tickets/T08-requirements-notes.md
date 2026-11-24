---
id: T08
title: Planned requirements and live notes
type: AFK
status: in-progress
iteration: 1
wave: 2
group: W2-B
blocked_by: [T05]
specs: ["003", "005"]
stories: ["005/US3", "005/US4"]
integration: ""
---

# T08: Planned requirements and live notes

## Goal

During the session the agent releases 1 or 2 planned requirements into the list next to the board, and shows short live notes in their panel.

## Scope

- Spec requirements: `003/R4`, `005/R6` (full plan: covered topics, release rule, one hint per turn), `005/R11`, `005/R12`.
- Prisma: `Observation` model and migration.
- api: choice of planned requirements at session creation, release rule in the interview plan, `requirement:new`, notes in the interviewer schema, `observation:new`, no notes when live notes are off.
- web: "Nowe wymagania" list with phase and time, and the "Notatki na żywo" panel (collapsible), as in state 2.1.

## Out of scope

- The live notes switch in the form (T20).

## Acceptance criteria

- [ ] `003/A4`: A new session has 1 or 2 unreleased requirements from the task.
- [ ] `005/A8`: With fixed random and fake clock, 2 requirements release after 1/3 and 2/3 of the session time.
- [ ] `005/A9`: Notes are stored and emitted when on; none are emitted when off.
- [ ] `005/A19`: Manual: in state 2.1 requirements and notes appear in their lists.

## Test boundaries

- Interview plan: pure unit tests with fake clock and fixed random source.
- Events through `socket.io-client` with the fake `LlmClient`.

## Files and hotspots

- `apps/api/src/harness` (plan, interviewer schema), `apps/api/src/sessions` (create), side panels of the session screen.
- Shares files with T06 and T07. Merge after T07.

## Handoff

Filled by `/handoff` when the ticket is implemented.
