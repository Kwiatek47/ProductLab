---
id: T22
title: Mobile layouts
type: AFK
status: in-progress
iteration: 2
wave: 5
group: W5-A
blocked_by: [T09, T13, T19]
specs: ["001", "003", "004", "008"]
stories: ["004/US3"]
integration: ""
---

# T22: Mobile layouts

## Goal

Setup, history, results and the profile work fully on a phone. On a phone the session screen shows the conversation and a read-only board.

## Scope

- Spec requirements: `004/R8` and NFR12 in specs 001, 003 and 008.
- web: layouts from 360 px for login, profile dialog, home tabs, task dialog, quick start, history, details and result; session screen below 768 px with no palette, read-only board and stacked panels, as in `session.css` of the UI design.

## Out of scope

- Board editing on phones (not planned).

## Acceptance criteria

- [ ] `001/A14`: Manual: login, registration and profile dialog at 360 px without horizontal scrolling.
- [ ] `003/A11`: Manual: task dialog and quick start at 360 px.
- [ ] `004/A10`: Manual: at 375 px the board shows elements, has no palette and cannot be edited.
- [ ] `008/A9`: Manual: history, details and progress at 360 px.

## Test boundaries

- Manual checks in the browser at 360 px, 375 px and 768 px. A Vitest test for the read-only switch below 768 px.

## Files and hotspots

- Layout classes across `apps/web`. Run when the screens it touches are merged.

## Handoff

Filled by `/handoff` when the ticket is implemented.
