# 004: Whiteboard

- Status: `implemented`
- Date: 2026-11-24
- Features from [product.md](../product.md): F4
- Requirements from [requirements.md](../requirements.md): FR6, FR12 (board part), NFR5, NFR12

## Goal

The user draws their answer on a board made for the current phase, and never loses more than 30 seconds of work.

## Scope

React Flow board per phase, palettes, editing, sync over WebSocket with versions, live state in Redis, saving to PostgreSQL, read-only modes.

## Out of scope

- How the agent reads the board (board translator, spec 005).
- Board history and replay (iteration 3).

## User stories

1. US1: As a user I want to add, edit, delete and connect the elements of the current phase's palette.
2. US2: As a user I want my board to survive a refresh, a lost connection or a server restart.
3. US3: As a user on a phone I want to see the board without editing it.

## Functional requirements

- R1: Each `SessionPhase` has its own board: React Flow nodes and edges as one JSON document with a version number.
- R2: The palette is the one of the current phase (product.md, "Boards"). A node has an id, a type from the palette, a position and its fields (`text`, or `title` and `blocks` for a UI screen). An edge has an id, source, target and an optional label.
- R3: The user edits only the board of the current phase, only while the session is `IN_PROGRESS`.
- R4: The web app sends `board:update` with phaseId, version, nodes and edges 0.5 seconds after the last change. The server accepts version `n + 1` only, stores the state in Redis and acknowledges. An older or equal version gets the error `STALE_BOARD_VERSION`, and the client reloads the board from `session:join`.
- R5: The server validates the board: node types from the phase palette, edges between existing nodes, at most 100 nodes and 200 edges, each text at most 200 characters, at most 8 blocks per screen (proposed).
- R6: The server saves the board from Redis to PostgreSQL every 30 seconds while it changes, on phase change and at session end.
- R7: When the live state is missing in Redis, `session:join` loads it from PostgreSQL first (architecture.md, "Session resume").
- R8: Below 768 px width, and for ended sessions, the board is read-only: no palette, no editing, pan and zoom only.
- R9: The agent never changes a board. No server code writes a board except from `board:update` of the owner.

## User interface

- Artboard "3. Sesja": palette on the left with the phase's element types, board in the middle titled "Tablica · <phase>", hint "Strzałki rysujesz od kropki do kropki." Empty board shows "Pusta tablica. Kliknij element w palecie, żeby go dodać."
- Clicking a palette item adds a node in a free place. Selecting a node shows "Zaznaczono" with "Edytuj" and "Usuń". Double click edits the text.
- UI phase: a screen node holds a title and an ordered list of blocks; the palette item "Blok" adds a block to the selected screen.
- Phone (below 768 px): note "Na telefonie tablica jest tylko do podglądu.", no palette.

## Contracts

### Data model

`SessionPhase.board` (JSON: `{ nodes, edges }`) and `SessionPhase.boardVersion` (integer), from spec 003.

### WebSocket events

`board:update` as in [api.md](../api.md). New error code `STALE_BOARD_VERSION` in the acknowledgement. Live state key in Redis per session holds the boards of the session and their versions.

## Edge cases and errors

- `board:update` for a phase that is not current, or a session not `IN_PROGRESS`: error `INVALID_STATE`.
- Invalid board: error `VALIDATION_FAILED`, nothing stored.
- Two tabs of the same user: the older version loses and reloads.
- Server restart: at most 30 seconds of board changes are lost (NFR5).

## Acceptance criteria

- [ ] A1 (R1, R2): A `board:update` with valid nodes of the current palette and version 1 is acknowledged and returned by `session:join`.
- [ ] A2 (R4): Sending version 1 twice gives `STALE_BOARD_VERSION` on the second send.
- [ ] A3 (R5): A node type from another phase, an edge to a missing node, or 101 nodes give `VALIDATION_FAILED` and the board does not change.
- [ ] A4 (R3): `board:update` for a past phase or an ended session gives `INVALID_STATE`.
- [ ] A5 (R6): With a fake clock, a changed board is in PostgreSQL after 30 seconds.
- [ ] A6 (R7): After the Redis live state is deleted, `session:join` returns the board from PostgreSQL.
- [ ] A7 (R9): No harness or evaluation code path writes a board (test: a full agent turn leaves the board version unchanged).
- [ ] A8 (UI): Manual: add each element type of the System design palette, edit a text, connect two nodes with a label, delete a node; refresh the page and see the same board.
- [ ] A9 (UI, iteration 2): Manual: the Product sense and UI palettes work, including blocks inside a screen.
- [ ] A10 (R8, NFR12): Manual: at 375 px width the board shows the elements, has no palette and cannot be edited.
- [ ] A11 (R6): The board is in PostgreSQL immediately after a phase change and after the session ends, without waiting 30 seconds.

## Open questions

- None.
