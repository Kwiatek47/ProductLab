---
id: T13
title: Session history
type: AFK
status: in-review
iteration: 1
wave: 4
group: W4-A
blocked_by: [T09, T12]
specs: ["008"]
stories: ["008/US1", "008/US2", "008/US3"]
integration: "I1 MVP end to end"
---

# T13: Session history

## Goal

The user sees all their sessions with status and score, opens a past session with its result, conversation and boards, and deletes a session. This closes iteration 1.

## Scope

- Spec requirements: `008/R1`, `008/R2`, `008/R3`, `008/R6`.
- api: `GET /api/sessions` with pagination and status filter, `GET /api/sessions/:id` details, `DELETE /api/sessions/:id` for ended sessions.
- web: tab "Historia" on the home page with every status label from the design, details view with read-only boards per phase, delete with confirmation, live update of items in `EVALUATING`.

## Out of scope

- "Ponów" action (T16). Progress (T18).

## Acceptance criteria

- [x] `008/A1`: List returns own sessions, newest first, paginated, with status filter.
- [x] `008/A2`: Details of own session without hidden notes; 404 for another user's session.
- [x] `008/A3`: Delete of an ended session returns 204; of an `IN_PROGRESS` session, 409.
- [x] `008/A6`: Manual: every status label, opening the result, conversation and boards.
- [x] `008/A7`: Manual: delete after confirmation removes the item.

## Test boundaries

- Endpoints through supertest with real PostgreSQL, two users.
- History tab through Vitest with a mocked API.

## Files and hotspots

- `apps/api/src/sessions` (read and delete), home page tabs in `apps/web`. T18 also adds a home tab.

## Integration point I1: MVP end to end

After merge, the coordinator runs the full iteration 1 flow in the real app: register, log in, start a System Design session, draw, talk by text, receive a requirement and live notes, end, see the result, find it in history, refresh during a session. T08 must be merged first; if it is not, run the flow when it is.

## Handoff

- Date: 2026-11-24
- Branch: ticket/T13-history (from c4bf5ba)
- State: done and verified

### Behaviour
- `GET /api/sessions` (from T09 and T12) returns own sessions, newest first, paginated, with the status filter and `overallScore` (`008/R1`). No code change; a pagination test was added.
- `GET /api/sessions/:id` returns the details of an own session: the full state as in `session:join` without `agentThinking`, `pendingPhaseProposal`, `voiceOutput` and `voiceAvailable`. It has the task without hidden notes, the phases with boards, the messages, the released requirements, the live notes, the status and the times. Another user's session or an unknown id gives 404 `Session not found` (`008/R2`, `008/R6`).
- `DELETE /api/sessions/:id` deletes an own session of any status except `IN_PROGRESS` (204). PostgreSQL deletes the phases, messages, requirements, live notes, result and criterion scores in cascade. `IN_PROGRESS` gives 409 `A session in progress cannot be deleted`. Another user's session gives 404 (`008/R3`, `008/R6`).
- After the delete, leftover live state keys of the session in Redis are removed. A Redis error at that point is logged and not returned, because the rows are already gone.
- `DELETE /api/sessions/:id?status=CREATED` deletes only a `CREATED` session, else 409 `The session is not CREATED`. Another value or an unknown query field gives 400. "Wróć" in the brief uses it, so a brief left open in another tab never deletes a session that started or ended (found in review).
- web: home tab "Historia" (artboard "2. Strona główna"): filter "Status sesji", and a list with "N. title", mode, level, date and time, and a label: "X/100", "Oceniamy", "Ocena nieudana", "Porzucona", plus "W trakcie" and "Nierozpoczęta" for active sessions. 20 items per page with "Nowsze", "Starsze" and "Strona X z Y". An empty history shows "Nie masz jeszcze żadnej sesji." with a "Szybki start" button. An empty filter result shows "Brak sesji o tym statusie.".
- An item opens `/sessions/:id`, which shows the result (3.3) or the matching state screen.
- While the tab is open and an item on the page is `EVALUATING`, the tab fetches the page again every 10 seconds, also after a failed fetch ("Nie udało się odświeżyć historii."). Opening the tab fetches the page again. A hidden tab does not poll. A page that became empty goes back to the last page with items.
- "Zobacz rozmowę i tablice" in 3.3, and in 3.2, 3.4 and 3.5, opens `/sessions/:id/details`: task, mode, level, language, date and status, the read-only board of each phase that ran, "Nowe wymagania", "Notatki na żywo" (when the session had live notes on) and the whole conversation. Links: "Wróć do wyniku" ("Wróć do sesji" for `CREATED` and `IN_PROGRESS`) and "Historia sesji".
- "Usuń sesję" (not for `IN_PROGRESS`) opens a confirmation: "Usuniemy rozmowę, tablice, wymagania, notatki i wynik tej sesji. Tej operacji nie można cofnąć." with "Nie, wróć" and "Tak, usuń sesję". After the delete the home page opens on "Historia" (navigation state `{ tab: 'history' }`). A 409 shows "Nie można usunąć sesji, która trwa.".

### Changed modules
- `apps/api/src/sessions/sessions.controller.ts`: `GET :id`; `DELETE :id` takes `DeleteSessionQuery`.
- `apps/api/src/sessions/sessions.service.ts`: `details()`. `delete()` allows every status except `IN_PROGRESS`, takes the optional `CREATED` precondition, and clears live state keys after the delete.
- `apps/api/src/sessions/sessions.dto.ts`: `DeleteSessionQuery`. `session-views.ts`: the `SessionDetails` type.
- `apps/web/src/home/HistoryTab.tsx` (new). `apps/web/src/pages/HomePage.tsx`: tab "Historia" and `HomeLocationState`, which opens a tab from the navigation state.
- `apps/web/src/pages/SessionDetailsPage.tsx` (new) and the route `/sessions/:id/details` in `apps/web/src/App.tsx`.
- `apps/web/src/session/SessionResult.tsx`: the "Zobacz rozmowę i tablice" link in all end states.
- `apps/web/src/pages/SessionPage.tsx`: "Wróć" in the brief calls `api.deleteCreatedSession` (one line).
- `apps/web/src/api.ts`: `SessionDetails`, `HISTORY_PAGE_SIZE`, `sessionDetails`, `sessionHistory`, `deleteCreatedSession`. `labels.ts`: `sessionStatusLabels`, `sessionLabel`, `dateTime`.
- `docs/api.md`: `GET /api/sessions/:id` and the new `DELETE` rules. `docs/architecture.md`: status line.

### Tests
- `apps/api/test/session-list.e2e-spec.ts`: `008/A1` "pages the own sessions, newest first, with the total of all pages (008/A1)", with the T09 tests for own sessions, order and the status filter. The pagination test passed on its first run, because T09 already built pagination.
- `apps/api/test/session-history.e2e-spec.ts` (new, real PostgreSQL and Redis, two users):
  - `008/A2`: "returns the conversation, the boards, the released requirements and the live notes of an own session, without hidden notes (008/A2)"; "returns 404 for the session of another user (008/A2, R6)"; "returns 404 for an unknown id and 401 without login".
  - `008/A3`: "deletes an own COMPLETED session with its phases, messages, requirements, notes and result (204) (008/A3)"; "deletes an own EVALUATING / EVALUATION_FAILED / ABANDONED session (204) (008/A3)"; "returns 409 for an own IN_PROGRESS session and keeps it (008/A3)"; "returns 404 for the session of another user and keeps it (008/R6)"; "deletes live state keys that a racing write left in Redis (008/R3)".
  - Precondition: "deletes a CREATED session (204)"; "returns 409 for a COMPLETED session and keeps it with its result (a stale brief in another tab)"; "returns 400 for another precondition or an unknown query field".
- `apps/api/test/sessions.e2e-spec.ts`: the T05 test "returns 409 for a session in IN_PROGRESS / EVALUATING / COMPLETED" now covers only `IN_PROGRESS`, because spec 008/R3 allows deleting ended sessions.
- `apps/web/src/home/HistoryTab.test.tsx` (new, mocked API): `008/A6` "lists each session with task, mode, level, date and the label of its status (008/A6)" and "opens the session screen of an item, which shows the result or the state (008/A6)". Also the filter, pages, one page, empty history with quick start, empty filter, load error, refresh every 10 s, polling after a failed refresh, back to the last page, no polling while hidden, and `008/A7` "opens on the "Historia" tab after a session delete, from the navigation state (008/A7)".
- `apps/web/src/pages/SessionDetailsPage.test.tsx` (new): `008/A6` "shows the conversation, the read-only board of each phase, the requirements and the live notes (008/A6)"; `008/A7` "deletes the session after a confirmation that says it cannot be undone, then opens the history (008/A7)"; "Nie, wróć", the 409 message, 404, and no delete with "Wróć do sesji" for `IN_PROGRESS`.
- `apps/web/src/session/SessionResult.test.tsx`: the details link in 3.3 and in 3.2, 3.4 and 3.5. `apps/web/src/App.test.tsx`: "opens the session details at /sessions/:id/details (spec 008/R2)". `apps/web/src/pages/SessionPage.test.tsx`: "Wróć" sends `?status=CREATED`.
- `apps/web/src/home/home-test-helpers.tsx`: `HISTORY_URL` and a default empty history in `stubHome`.

### Verification
- `pnpm --filter api test`: 171 of 171 passed (22 suites).
- `pnpm --filter api test:e2e` with `DATABASE_URL=.../productlab_t13` and `REDIS_URL=redis://localhost:6379/5`: 264 of 264 passed (21 suites), 2 runs in a row after the last change.
- `pnpm --filter api typecheck`: exit 0. `pnpm --filter api lint`: exit 0. `pnpm --filter api prisma:check`: "No difference detected." No schema change.
- `pnpm --filter web test`: 187 of 187 passed (18 files). `pnpm --filter web typecheck`: exit 0. `pnpm --filter web lint`: exit 0. `pnpm --filter web build`: built.
- Mutation checks. Each of these made a test fail: no Redis cleanup after the delete; no page reset on a filter change; no polling timer; polling not restarted after a failed fetch; polling in a hidden tab; no page clamp; the tab not read from the navigation state.
- Manual `008/A6` and `008/A7`: Playwright against `node dist/main.js` on port 3013 (no `OPENAI_API_KEY`) and Vite on port 5113. I ran it before and after the review fixes, with the same result. The user had sessions set to `ABANDONED`, `EVALUATION_FAILED` and `EVALUATING` in PostgreSQL, one real session (start, message, end, offline result 50) and one `CREATED` session. "Historia" showed the labels "Nierozpoczęta", "50/100", "Oceniamy", "Ocena nieudana" and "Porzucona" with task, mode, level, date and time. After I set the `EVALUATING` session to `EVALUATION_FAILED` in PostgreSQL, its label changed within 11 seconds without a reload. The filter "Ocena nieudana" showed 2 items. The "50/100" item opened 3.3. "Zobacz rozmowę i tablice" opened the details with the read-only board, "Nowe wymagania", "Notatki na żywo" and the 3 messages. "Usuń sesję" showed the confirmation text. "Tak, usuń sesję" opened home on "Historia" with 4 items left, and PostgreSQL had no session row and no evaluation row of it. "Wróć" in a brief still deleted the `CREATED` session. At 360 px the details page, the dialog and the history tab have no horizontal scroll.
- The UI prototype on claude.ai was not reachable. The tab and the details page follow the spec text for artboard "2. Strona główna", not the artboard. The author should compare them.
- After the merge of T18 (026cfa2): `SessionsService.delete` also deletes the progress cache entry for every deleted status (`008/R5`, test "reads PostgreSQL again after the user deletes a COMPLETED session from the history (008/A5)" in `apps/api/test/progress.e2e-spec.ts`). api unit 176 of 176; e2e 279 of 279 in 3 runs in a row, after one earlier run where the T15 voice test "A9: with the speaker off…" failed once (it passed 11 times in a row alone; leftover sessions of other suites can take queued LLM answers, see T12). `prisma:check`: no difference. web 194 of 194, typecheck, lint and build pass.
- `/code-review` (medium) found 6 issues. All are fixed: a brief left open in another tab could delete a finished session (now the `status=CREATED` precondition); a Redis error after a committed delete returned 500; polling stopped after one failed fetch; a page that became empty showed "no sessions"; "Wróć do wyniku" was shown for sessions without a result; the hidden tab polled.

### Open issues
- The history label for `EVALUATION_FAILED` is "Ocena nieudana" without "· Ponów". The retry action is T16.
- The spec lists 4 labels. Active sessions are in the history too (R1 lists all own sessions), so I added "W trakcie" (`IN_PROGRESS`) and "Nierozpoczęta" (`CREATED`). The filter calls `COMPLETED` "Oceniona". The author may want other words.
- New contract detail: the optional query `status=CREATED` on `DELETE /api/sessions/:id`. It is in `docs/api.md`, but not in the spec. It protects "Wróć" in the brief now that ended sessions can be deleted. The author should confirm it.
- Deleting an `EVALUATING` session does not stop its evaluator call. The call ends and stores nothing, because `saveResult` writes only while the session is `EVALUATING`, under a row lock. The T12 account delete test covers this path; there is no new test for it.
- TDD order: I wrote the history tab and the details page in one step after their first failing test, so their later tests passed on the first run. The mutation checks show that the tests catch the main behaviours.
- `008/A10` (300 ms p95 with 50 sessions) was not measured. It is not in this ticket's criteria.

### For the next agents
- T16 (retry): add "Ponów" to the `EVALUATION_FAILED` item in `HistoryTab.tsx` (the label comes from `sessionLabel()` in `labels.ts`) and to `StatusCard` in `SessionResult.tsx`. The tab fetches again every 10 s while an item is `EVALUATING`, so a retried item shows "Oceniamy" and then the result.
- T18 (progress): `TABS` in `HomePage.tsx` now has `history`; add `progress` after it. `HomeLocationState` opens a tab from the navigation state. `stubHome` already answers `HISTORY_URL`; add the progress URL to its defaults. Spec 008/R5: a session delete must delete the progress cache entry. Do it in `SessionsService.delete`, after `deleteMany`.
- T21 (cache): `SessionsService.delete` changes `bestScore`, `averageScore`, the own task status and the progress of the user. Delete those cache entries there.
- T22 (mobile): the history list, the details page and the delete dialog have no horizontal scroll at 360 px. The details page puts the board above the requirements, the notes and the conversation. The board there is always read only.
- T14 (multi-phase): the details page shows one read-only `BoardPanel` per phase with `startedAt`. `MessageView` has no phase id, so the conversation is one list for all phases. `SessionDetails` omits `pendingPhaseProposal`; the `Omit` in `session-views.ts` and `api.ts` keeps working when T14 changes its type.
- Tests: `pastSession(user, status)` in `session-history.e2e-spec.ts` builds an ended session with a board, 2 messages, one released and one planned requirement, a live note, and a result for `COMPLETED`.
