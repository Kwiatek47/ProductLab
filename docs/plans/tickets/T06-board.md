---
id: T06
title: System design board with autosave
type: AFK
status: in-review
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

- [x] `004/A1`: Valid `board:update` version 1 is acknowledged and returned by `session:join`.
- [x] `004/A2`: Same version twice gives `STALE_BOARD_VERSION`.
- [x] `004/A3`: Wrong type, edge to missing node or 101 nodes give `VALIDATION_FAILED`.
- [x] `004/A4`: Update for a past phase or ended session gives `INVALID_STATE`.
- [x] `004/A5`: With a fake clock, a changed board is in PostgreSQL after 30 s.
- [x] `004/A6`: Without Redis live state, `session:join` returns the board from PostgreSQL.
- [x] `004/A7`: A full agent turn leaves the board version unchanged.
- [x] `004/A8`: Manual: every System Design element, edit, connect, delete, refresh keeps the board.
- [x] `005/A5`: Board translator unit tests, move-only change gives no change line.
- [x] `005/A6`: Board change triggers a turn after 10 s; own turns 20 s apart; user message always answered.

## Test boundaries

- Board translator and triggers: pure unit tests with a fake clock.
- `board:update` through `socket.io-client`, real Redis and PostgreSQL.
- Board component behaviour through Vitest.

## Files and hotspots

- `apps/api/src/realtime` (new event), `apps/api/src/harness` (translator, trigger), `apps/api/src/sessions` (board store), session screen in `apps/web`.
- Shares the harness and the session screen with T07 and T08. Merge T06 first.

## Handoff

- Date: 2026-11-24
- Branch: ticket/T06-board
- State: done and verified

### Behaviour
- `board:update` `{ phaseId, version, nodes, edges }` stores the full board of the current phase in Redis and acknowledges `{ phaseId, version }` (`004/R1`, `004/R2`, `004/R4`).
- Only the stored version plus 1 is accepted. Any other version gives `STALE_BOARD_VERSION`. A Lua script checks and writes in one step, so two tabs cannot both win (`004/R4`).
- The payload is validated: node `{ id, type, position, data: { text } }`, edge `{ id, source, target, label? }`, unknown fields rejected, at most 100 nodes and 200 edges, text and label up to 200 characters, types from the phase palette, edges between existing nodes, unique ids. A broken rule gives `VALIDATION_FAILED` and nothing is stored (`004/R5`).
- An update for a phase that is not current, or for a session that is not `IN_PROGRESS`, gives `INVALID_STATE` (`004/R3`).
- The board is saved from Redis to PostgreSQL 30 s after the first unsaved change. A newer version in PostgreSQL is never replaced (`004/R6`, the 30 s part).
- `session:join` returns the newest boards: from Redis, or from PostgreSQL when Redis lost them. After a lost Redis state, the next `board:update` loads the PostgreSQL board into Redis first (`004/R7`).
- No harness code writes a board. The harness port has no board write method (`004/R9`).
- Board translator: elements by type, connections with labels, unconnected elements, and the changes since the last finished agent turn. A move is not a change (`005/R5`).
- Every interviewer turn has the board text in its context (`005/R8`).
- A board change that is more than a move starts an agent turn 10 s after the last change. Own turns are at least 20 s apart. An own turn may stay silent (`requireSay: false`). An own turn with no board change since the last turn makes no call. When a board turn replaces the turn of a user message or of the first question, the new turn still answers the user or asks the first question (`005/R7`).
- web: the session screen shows "Tablica · Projekt systemu", the hint "Strzałki rysujesz od kropki do kropki.", the palette (Klient, Serwis, Baza danych, Cache, Kolejka), the empty text and a React Flow board. A palette click adds a node in a free grid place. A selected node or edge shows "Zaznaczono" with "Edytuj" and "Usuń". A double click edits the text or the label. Arrows go from the right dot of one node to the left dot of another. The board sends its full state 0.5 s after the last change, one request at a time. After `STALE_BOARD_VERSION` it joins again and shows the server board. After another error it shows a red note and tries again on the next change. An ended session shows the board read-only (`004/US1`, `004/US2`).

### Changed modules
- `apps/api/src/common/timers.ts`: injectable `Timers` (`SystemTimers` uses `setTimeout`). `fake-clock.ts`: `FakeClock` is both `Clock` and `Timers` for tests (`advance`, `settle`). Registered in `CommonModule`.
- `apps/api/src/sessions/board.ts`: board types, limits, `boardProblems` (palette, edge ends, unique ids), `sameContent` (ignores positions).
- `apps/api/src/sessions/live-board.store.ts`: `LiveBoardStore`, Redis hash `live-board:<sessionId>`, one field per phase id with `{ version, board }`.
- `apps/api/src/sessions/boards.service.ts`: `BoardsService` (`boardsOf`, `accept`, `saveBoards`, 30 s autosave) and `StaleBoardVersionError`.
- `apps/api/src/sessions/sessions.service.ts`: `updateBoard` (owner, status, current phase), live boards in `getState` and `loadTurn`. `sessions.module.ts` exports `BoardsService`.
- `apps/api/src/realtime`: `board:update` handler, `BoardUpdateDto` with nested DTOs, error code `STALE_BOARD_VERSION`.
- `apps/api/src/harness`: `board-translator.ts`, `own-turn-triggers.ts` (10 s quiet time, 20 s spacing), `HarnessService.boardChanged`, trigger `board-change`, board text in `buildInterviewerRequest` (4th parameter), `TurnData.board`.
- `apps/api/test/test-app.ts`: `FakeClock` now comes from `src/common/fake-clock.ts`. A `FakeClock` passed to `createTestApp` also replaces `Timers`.
- `apps/web/src/board.ts`: wire types, palettes, `toWireBoard`, `freePosition`, `newElementId`. `components/BoardPanel.tsx`: the board. `pages/SessionPage.tsx`: the board replaces the placeholder. `api.ts`: `PhaseState.board` is `Board`. `test-setup.ts`: jsdom stubs for React Flow.
- `apps/web/package.json`: `@xyflow/react` 13 (React Flow, in the stack table).
- Docs: `docs/api.md` (`board:update` contract, acknowledgement, limits, errors), `docs/architecture.md` (status, `live-board:<id>` key, triggers, `Timers`).

### Tests
- `apps/api/test/board.e2e-spec.ts` (socket.io-client, real PostgreSQL and Redis, fake clock and LLM):
  - `004/A1`: "A1: acknowledges a valid version 1 of the current palette, and session:join returns it".
  - `004/A2`: "A2: gives STALE_BOARD_VERSION for the same version twice and for a skipped version".
  - `004/A3`: "A3: VALIDATION_FAILED, and the board does not change" for a node type of another phase, an edge to a missing node, 101 nodes, a text of 201 characters, an unknown node field and a label of 201 characters. Also payload shape cases and "accepts 100 nodes".
  - `004/A4`: "A4: INVALID_STATE" for a phase that is not current, a session that ended, a session that has not started, and before `session:join`.
  - `004/A5`: "A5: a changed board is in PostgreSQL 30 seconds after the change, not before" and "A5: saves the newest version when the board changed again within the 30 seconds".
  - `004/A6`: "A6: without the Redis live state, session:join returns the board from PostgreSQL, and the next version works".
  - `004/A7`: "A7: full agent turns leave the board version unchanged" (a user message turn and a board change turn).
  - `005/R7`, `005/R8`: "005/R7, R8: a board change makes an agent turn 10 seconds later, with the board as text in the context" and "a move only makes no agent turn".
- `apps/api/src/harness/board-translator.spec.ts` (`005/A5`): empty board, types, connections with labels, unconnected elements, all change kinds, "reports nothing when elements only moved".
- `apps/api/src/harness/own-turn-triggers.spec.ts` (`005/A6`): "fires a board change turn 10 seconds after the last change", "keeps two own-initiative turns at least 20 seconds apart", independent sessions, `forget`.
- `apps/api/src/harness/harness.service.spec.ts` (`005/A6`, `005/R8`): a board turn after 10 s with the board in the context, a silent own turn sends no message, a change shows only once, a move makes no turn, "still answers the user when a board change replaces the turn of a user message", "still asks the first question when a board change replaces the first turn". The old tests use the shared `FakeClock`.
- `apps/api/src/sessions/board.spec.ts`, `src/common/fake-clock.spec.ts`, and new cases in `context-builder.spec.ts` and `interview-plan.spec.ts`.
- `apps/web/src/components/BoardPanel.test.tsx`: title, hint, palette, empty text; add from the palette and send after 0.5 s with the next version; one update for quick changes; edit with "Edytuj" and with a double click; "Usuń" with connections and with several selected elements; reload after `STALE_BOARD_VERSION`; no resend loop after an error; no send after the board becomes read-only; read-only board.
- `apps/web/src/pages/SessionPage.test.tsx`: board from the joined state, `board:update` for the current phase with the next version, read-only board after the session ended.

### Verification
- `pnpm --filter api test`: 77 of 77 passed (14 suites).
- `pnpm --filter api test:e2e` with `DATABASE_URL=.../productlab_t06` and `REDIS_URL=redis://localhost:6379/6`: 95 of 95 passed (8 suites).
- `pnpm --filter api typecheck`: exit 0. `pnpm --filter api lint`: exit 0. `pnpm --filter api prisma:check`: "No difference detected." No migration: `SessionPhase.board` and `boardVersion` already existed.
- Harness coverage (jest `--coverage` on `src/harness`): 94.3% of statements, 96.1% of lines. `board-translator.ts`, `interview-plan.ts` and `own-turn-triggers.ts`: 100% of lines.
- `pnpm --filter web test`: 45 of 45 passed (5 files). `pnpm --filter web typecheck`: exit 0. `pnpm --filter web lint`: exit 0. `pnpm --filter web build`: built, with a chunk size warning (569 kB).
- Mutation checks: without the version check in the Lua script, without the palette check, or with a 20 s save delay, 6 board e2e tests failed (A2, A3, A5, A6).
- Manual `004/A8`, Playwright against `node dist/main.js` (port 3006, no `OPENAI_API_KEY`) and the Vite dev server (port 5106) at 1400 px: the empty board showed the hint and the empty text. I added all 5 palette types. A double click on Serwis changed its text to "API Gateway". A drag from the Klient dot to the Serwis dot made an arrow, and "Edytuj" gave it the label "HTTPS". "Usuń" deleted Cache. After a reload the board had the same 4 nodes, 1 edge and the label. A new node led to one agent message about 10 s later. PostgreSQL had the board version after 30 s. At 375 px there was no horizontal scroll. I ran it again after the review fixes with the same result.
- The UI prototype on claude.ai was not reachable. The board follows the spec text for artboard "3. Sesja", not the artboard. The author should compare them.
- `/code-review` (medium) on the branch found 6 issues. Fixed: an endless resend after a failed `board:update`, a send after the board became read-only, and "Usuń" removing only one of several selected elements. The other 3 are in "Open issues".

### Open issues
- Per-session harness memory (`OwnTurnTriggers` state and the last seen board) is removed only by `HarnessService.stop` (account delete, after the merge of T19). T07 should call `stop` or the same cleanup at session end (see below).
- After the merge of T09, T10 and T19: account delete also deletes `live-board:<sessionId>` and cancels the pending board save (`BoardsService.forget`, test "leaves no rows and no Redis keys of the user..." in `test/account.e2e-spec.ts`).
- An own turn that makes no call (the board change was undone within 10 s) still counts for the 20 s spacing. Small; not fixed.
- A graceful shutdown cancels pending board saves. The board stays in Redis, so nothing is lost unless Redis is lost too. T07 and T14 save at session end and phase change.
- After an API restart, the first turn sees the whole board as "added", because the last seen board is in process memory.
- The live boards use their own Redis key `live-board:<sessionId>`, not a field of `live-session:<id>`. So a parallel ticket that writes `live-session:<id>` cannot overwrite boards. `docs/architecture.md` says so.
- The board is not sent to other open tabs. A second tab sees the change only after a reload or a stale version. The spec allows this.
- The web bundle is now 569 kB because of React Flow. Vite warns about the chunk size. Code splitting is out of scope.
- Product sense and UI palettes, screen blocks (`004/R5`, at most 8 blocks), and the save on phase change and session end are T14. The phone read-only view is T22.

### For the next agents
- `BoardsService.saveBoards(sessionId)` (exported by `SessionsModule`) saves all live boards of a session to PostgreSQL now. T07 calls it at session end, T14 on phase change (`004/R6`, `004/A11`).
- T07: inject `Timers` from `src/common/timers.ts` for the session clock and the silence trigger. In tests, `createTestApp(new FakeClock())` replaces it; call `clock.advance(ms)` and then `await clock.settle()`. Add silence and the phase timer to `OwnTurnTriggers` (`src/harness/own-turn-triggers.ts`, type `OwnTrigger`), so they share the 20 s spacing. At session end, call `OwnTurnTriggers.forget` (add a `HarnessService` method for it) and delete the `seenBoards` entry.
- T07 and T08: `buildInterviewerRequest` now takes a 4th parameter `boardText`. `TurnData` has `board`. `effectiveTrigger` in `harness.service.ts` turns a board turn into a user-message or start turn when needed. Keep this when you add triggers.
- T14: palettes are in `PhaseDefinition.palette` (api) and in `palettes` in `apps/web/src/board.ts` (web). Node `data` has only `text`. UI screens need `title` and `blocks` in `BoardNodeDataDto`, `BoardNode`, `toWireBoard`, `sameContent` and the translator. The web `BoardPanel` is keyed by phase id, so a new phase gets a new board. A phase that is not current is read-only. For boards of earlier phases in the context, `describeBoard(board, board)` gives the text without changes.
- T12: the final boards are in `SessionPhase.board` after `saveBoards`.
- A ticket that clears the live state must delete `live-board:<sessionId>` together with `live-session:<id>`.
