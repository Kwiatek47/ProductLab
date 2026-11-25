---
id: T26
title: Board - keep the last change on reload, place new elements apart
type: AFK
status: in-review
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

- [x] B1: A test changes the board, fires `pagehide` before 0.5 s, and sees one `board:update` with the change sent at once.
- [x] B2: A test with no pending change fires `pagehide` and sees no `board:update`.
- [x] B3: A unit test of `freePosition` adds 6 elements one after another to a board with 2 elements joined by a labelled edge; no new box overlaps another box or the straight line between the 2 joined elements.
- [x] B4: Manual in the browser: add an element, reload within 0.5 s, the element is still there.

## Test boundaries

- Vitest with the fake socket used by `BoardPanel.test.tsx`. Fake timers for the 0.5 s.

## Files and hotspots

- `apps/web/src/components/BoardPanel.tsx`, `apps/web/src/board.ts` and their tests. T27 changes the session page, not these files.

## Handoff

- Date: 2026-11-25
- Branch: ticket/T26-board-fixes
- State: done and verified

### Behaviour
- On `pagehide`, and on `visibilitychange` to `hidden`, the board sends its pending change at once instead of waiting for the 0.5 s timer. Nothing is sent when the server already has the board (`004/R4`, `004/R7`).
- A new element from the palette goes to the first grid place where its box, with a 48 px gap around it, covers no element box and no edge line. An edge line is the straight line between the centres of its 2 elements (spec 004, "User interface").
- The grid columns are now 240 px apart (one element width of 144 px plus 2 gaps of 48 px). Rows are 112 px apart. Before, columns were 200 px apart.
- `freePosition` uses the size React Flow measured (`node.measured`) when it has one, for example a tall screen with blocks. Otherwise it uses `NODE_SIZE` (144 x 64 px).

### Changed modules
- `apps/web/src/components/BoardPanel.tsx`: one effect adds the `pagehide` and `visibilitychange` listeners and calls the existing `flush`. `addNode` passes the edges to `freePosition`.
- `apps/web/src/board.ts`: `NODE_SIZE` (exported), new `freePosition(nodes, edges)` with box overlap and segment-box (Liang-Barsky) checks.

### Tests
- `apps/web/src/components/BoardPanel.test.tsx`, describe "BoardPanel before the page closes":
  - B1: "B1: sends the pending change at once on pagehide, before the 0.5 s delay" and "B1: sends the pending change at once when the page becomes hidden".
  - B2: "B2: sends nothing on pagehide when no change is pending" and "B2: sends nothing on pagehide for an untouched board".
  - The old test "sends one update for several quick changes ..." now expects x positions 40, 280, 520 (the wider columns).
- `apps/web/src/board.test.ts` (new):
  - B3: "B3: 6 new elements cover no element and not the line between 2 joined elements".
  - "does not cover an element placed between the grid places", "leaves room for an edge label between neighbours", "uses the measured size of an element when React Flow has it".
- RED before each fix: the 2 B1 tests failed (`expected [] to have a length of 1`). The B3 test, the off-grid test and the measured-size test failed with the old `freePosition` (`expected true to be false`). The B2 tests and the label-room test passed with the old code too; they guard the new code.

### Verification
- `pnpm --filter web test`: 236 of 236 passed (21 files).
- `pnpm --filter web typecheck`: exit 0.
- `pnpm --filter web lint`: exit 0.
- Manual B4: Vite dev server of this branch (port 5126) against the running Docker `api` (port 3000), viewport 800 x 600. New test account, System Design session started. A script clicked "Serwis" and called `location.reload()` 50 ms later. After the reload the board showed the Serwis element. `GET /api/sessions/:id` returned `boardVersion` 1 with one `service` node at (40, 40).
- Manual placement: I added 6 more elements in the same session. React Flow rendered them 144 x 53 px, 240 px apart in columns and 112 px apart in rows, with no overlap.
- `/code-review` was not run.
- Note: corepack is not installed on this machine. `pnpm install --frozen-lockfile` ran with the system pnpm 10.28.0, the version in `package.json`.

### Open issues
- If a `board:update` is in flight when the page closes, a change made after it is not sent (the existing one-request-at-a-time rule). The window is one round trip. Not fixed; the author can decide if it needs a follow-up.
- The test session from B4 was left `IN_PROGRESS` on the local Docker database (test account `t26-...@example.test`). It ends by the time limit.
- The placement test checks the line between element centres. React Flow draws a bezier curve from the right dot to the left dot, which can bend a little outside that line. The 48 px gap covers most cases.

### For the next agents
- `freePosition(nodes, edges)` now needs the edges. Nodes may carry `id` and `measured`; both are optional.
- `NODE_SIZE` in `board.ts` must match the `w-36` card width in `BoardPanel.tsx`.
