---
id: T26
title: Board - keep the last change on reload, place new elements apart
type: AFK
status: todo
iteration: 2
wave: 7
group: W7-A
blocked_by: []
specs: ["004"]
stories: ["004/US1", "004/US2"]
integration: ""
---

# T26: Board - keep the last change on reload, place new elements apart

Gap ticket from T25 (I1 findings on 2026-11-25). Bug fixes: no new spec.

## Goal

A board change made less than 0.5 seconds before a page reload or close is not lost. A new element never covers an existing element or an edge label.

## Scope

- `004/R4` (the client sends the full board 0.5 s after the last change) and `004/R6`/`004/R7` (the board survives a refresh).
- Web only: `apps/web/src/components/BoardPanel.tsx` and `apps/web/src/board.ts`.
- Reload: on `pagehide` (and `visibilitychange` to `hidden`), send the pending board at once instead of waiting for the 0.5 s timer. Do not send when nothing is pending.
- Placement: `freePosition` must place a new element so that its box does not overlap any element box, and leaves room for an edge label between neighbours (at least one element width plus a gap between columns).

## Out of scope

- Server changes. The `board:update` contract stays the same.

## Acceptance criteria

- [ ] B1: A test changes the board, fires `pagehide` before 0.5 s, and sees one `board:update` with the change sent at once.
- [ ] B2: A test with no pending change fires `pagehide` and sees no `board:update`.
- [ ] B3: A unit test of `freePosition` adds 6 elements one after another to a board with 2 elements joined by a labelled edge; no new box overlaps another box or the straight line between the 2 joined elements.
- [ ] B4: Manual in the browser: add an element, reload within 0.5 s, the element is still there.

## Test boundaries

- Vitest with the fake socket used by `BoardPanel.test.tsx`. Fake timers for the 0.5 s.

## Files and hotspots

- `apps/web/src/components/BoardPanel.tsx`, `apps/web/src/board.ts` and their tests. T27 changes the session page, not these files.

## Handoff

Filled by `/handoff` when the ticket is done.
