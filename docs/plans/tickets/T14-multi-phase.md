---
id: T14
title: Multi-phase modes and phase change
type: AFK
status: in-review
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

- [x] `004/A9`: Manual: Product sense and UI palettes, including blocks inside a screen.
- [x] `004/A11`: Board is in PostgreSQL right after a phase change and after the session ends.
- [x] `005/A10`: Phase timer or `requestPhaseChange` proposes; accept changes the phase and saves the board; decline waits 3 minutes; no proposal in the last phase.
- [x] `005/A13`: Coverage of the board translator and the interview plan is at least 80%.
- [x] `005/A16`: Manual: state 2.3 in Product Decomposition, both buttons work.
- [x] `005/A18`: 60 s of silence triggers an agent turn.

## Test boundaries

- Phase logic and triggers in the harness with a fake clock.
- Phase events through `socket.io-client`.
- Palettes through Vitest.

## Files and hotspots

- `apps/api/src/catalog` (definitions, seed), `apps/api/src/harness`, `apps/api/src/realtime`, session screen in `apps/web`. Runs alone in its group because it touches the same harness and screen files as T12.

## Handoff

- Date: 2026-11-25
- Branch: ticket/T14-multi-phase
- State: done and verified. Merged with `main` at fcb807c (T13, T18, T21).
- Earlier attempts: a first agent wrote commits 0de0316 and 18e1a3d and was stopped by a restart. A second agent finished its uncommitted fixes, fixed the review findings and merged `main`.

### Behaviour
- Product Sense (1 phase) and Product Decomposition (product sense, UI, system design) run from start to end (002/R1, R4). `DEFINITION_VERSION` is `2026-11-24.2`.
- The seed adds tasks for every mode and level, at least 2 each (12 tasks in total).
- Product sense and UI palettes on the board. A UI screen has a `title` and 1 to 8 ordered blocks (`map`, `legend`, `button`, `text`, `list`) (004/R2).
- The live boards go to PostgreSQL at a phase change and at the session end (004/R6, A11).
- The phase timer, or `requestPhaseChange` of the interviewer, proposes the next phase: the agent says so, then `phase:proposed`. No proposal in the last phase and no second proposal while one waits (005/R13).
- `phase:respond` accept: boards saved, phase `DONE`, next phase `ACTIVE`, `phase:changed`, then the agent introduces the new phase. Decline: next proposal at the earliest 3 minutes later (005/R14).
- A failed phase change puts the proposal back, so the user can accept again. A proposing turn that fails tries again 20 seconds later.
- 60 seconds without a user message or board change start an agent turn (005/R7). No own turn while the user records (006/R5).
- The context of a turn has the boards of earlier phases as text (005/R8). The translator describes screens with their blocks.
- web: phase stepper in the header, proposal card with "Jeszcze chwilę" and "Przejdź dalej" (state 2.3), orange phase clock when the phase time is up or a proposal waits, both new palettes, blocks inside screens, "Blok" menu.
- web: "Przejdź dalej" first sends the unsent board changes (`BoardPanel` `syncRef`). An answer that gets `INVALID_STATE` (another tab answered) loads the state again and hides the card.

### Changed modules
- `apps/api/src/catalog`: Product sense and UI phases, the 2 new modes, seed tasks.
- `apps/api/src/harness`: phase proposal in `harness.service.ts`, silence and phase timer in `own-turn-triggers.ts`, `SessionClock.changePhase` and the phase timer in `session-clock.ts`, screens in `board-translator.ts`, earlier boards in `context-builder.ts`, phase hint in `interview-plan.ts`.
- `apps/api/src/sessions`: `startNextPhase` (one transaction, live state written under the row lock and restored on failure), proposal keys in `session-state.store.ts`, `pendingPhaseProposal` in the state, screen validation in `board.ts`.
- `apps/api/src/realtime`: `phase:respond`, `phase:proposed`, `phase:changed`.
- `apps/web/src`: `board.ts` palettes and blocks, `components/BoardPanel.tsx`, `session/PhaseProposalCard.tsx`, `pages/SessionPage.tsx`, `pages/SessionClocks.tsx`.
- `docs/api.md` ("Phases", events), `docs/architecture.md` (status, triggers, session clock, Redis keys).

### Tests
- `apps/api/test/phases.e2e-spec.ts`: 005/A10 ("the phase timer proposes the next phase", "requestPhaseChange of the interviewer proposes the next phase", "makes no proposal in the last phase", "accept saves the board at once, ends the phase, starts the next one...", "decline keeps the phase, and the next proposal comes 3 minutes later", "keeps the proposal when the phase change fails"), 004/A11 (board in PostgreSQL right after accept, in the accept test), 005/A18 ("60 seconds without a user message or board change triggers an agent turn"), restart rebuilds the phase timer, UI board with 9 blocks refused.
- `apps/api/test/session-clock.e2e-spec.ts` "saves the live board before the end...": 004/A11 at the session end (from T07, still green).
- `apps/api/src/harness/harness.service.spec.ts` "phase changes (spec 005/R13, R14)": proposal rules with a fake clock, new phase intro, early timer, pause, failed proposing turn.
- `apps/api/src/harness/session-clock.spec.ts`: phase timer, `changePhase`, rebuild.
- `apps/api/src/harness/board-translator.spec.ts`, `apps/api/src/sessions/board.spec.ts`: screens and blocks. 005/A13: coverage of `board-translator.ts` 100% lines, 94.23% branches; `interview-plan.ts` 100%.
- `apps/api/src/catalog/definitions.spec.ts`, `apps/api/test/catalog.e2e-spec.ts`: modes, criteria, palettes, seed.
- `apps/web/src/components/BoardPanel.test.tsx` "BoardPanel palettes of Product sense and UI (spec 004/R2, A9)" and "syncRef sends the unsent changes at once...".
- `apps/web/src/pages/SessionPage.phases.test.tsx`: stepper, card, orange clock, accept, decline, error, `phase:changed` from another tab, board sync before accept, `INVALID_STATE` reload.
- `apps/api/test/board.e2e-spec.ts` "a move only makes no agent turn": now counts only the turns of its own session, because silence turns of earlier sessions made it flaky.

### Verification
- api: unit 214/214 passed; e2e 307/307 passed in 2 runs in a row after the merge; typecheck and lint clean; `prisma:check` "No difference detected".
- web: 211/211 tests passed; typecheck, lint and build clean.
- Manual (Playwright on Vite 5114 and API 3014, offline LLM, voice off): Product Decomposition session; palette "Użytkownik, Problem, Cel, Metryka, Funkcja"; stepper with 3 phases. The phase end was moved to now in PostgreSQL and Redis and the API restarted: card "Agent proponuje przejście do fazy Projekt interfejsu." with both buttons, phase clock orange (004/A9, 005/A16). "Jeszcze chwilę" hid the card and set the pause key. After a second proposal, a card added just before "Przejdź dalej" reached PostgreSQL (first phase `DONE`, version 2, 6 nodes). The UI board showed "Ekran, Blok", a screen with the blocks Mapa, Legenda, Przycisk, and the stepper with a check on Product sense. At 390 px there was no horizontal scroll.
- The claude.ai UI prototype was not reachable. The screens follow the spec text only.

### Open issues
- The phase name "Product sense" is English in a Polish UI. Mode names are English too, and product.md gives no Polish phase name. The author should decide.
- The offline interviewer asks its fixed System Design question ("od jakich komponentów zaczniesz") in every phase. Fine for local runs; T24 uses real models.
- A decline in one tab does not hide the card in another tab at once. The other tab hides it after its own answer gets `INVALID_STATE`.
- 2 e2e flakes were seen and fixed: silence turns of earlier sessions in `board.e2e-spec.ts`, and a background evaluation that took a `FakeLlmClient` reply queued by a later test in `phases.e2e-spec.ts` (its `afterEach` now waits for the evaluations). Other suites that queue replies after ending sessions may need the same wait.

### For the next agents
- T22: the session screen has the phase stepper and the proposal card; `BoardPanel` takes `syncRef` and is read-only for a phase that is not `ACTIVE`. Mobile layouts must keep them.
- T24: test the phase proposal wording and `requestPhaseChange` with real models; check that the interviewer introduces a new phase (trigger `phase-start`, `awaitsPhaseIntro`).
- Redis keys `live-session:<id>:phase-proposal` and `live-session:<id>:next-proposal-at`; `SessionStateStore.delete` removes them.
- `SessionClock.track(sessionId, deadlineAt, phaseEndsAt?)`: leave `phaseEndsAt` out to keep the phase timer.
- Any change to mode or phase definitions must bump `DEFINITION_VERSION` (modes cache key).
