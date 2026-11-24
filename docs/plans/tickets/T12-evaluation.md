---
id: T12
title: Evaluation and result view
type: AFK
status: in-review
iteration: 1
wave: 3
group: W3-A
blocked_by: [T06, T07]
specs: ["007"]
stories: ["007/US1", "007/US2", "007/US4"]
integration: ""
---

# T12: Evaluation and result view

## Goal

After the session ends, a separate evaluator scores it in the background, and the session screen shows the result, the failure or the abandoned state without a reload.

## Scope

- Spec requirements: `007/R1` to `007/R7`, `007/R9`, `007/R10`.
- Prisma: `Evaluation` and `CriterionScore` models and migrations.
- api: `evaluation` module, evaluator call through `LlmClient`, schema check with one retry, score formula, `session:status`, restart of unfinished evaluations, `GET /api/sessions/:id/evaluation`.
- web: states 3.2 (evaluating), 3.3 (result), 3.4 (failed, without the retry button) and 3.5 (abandoned) from page "Sesja: stany".

## Out of scope

- Retry endpoint and buttons (T16). History (T13).

## Acceptance criteria

- [x] `007/A1`: Ending a session leads to `COMPLETED`, stored scores and `session:status`; the end request returns at once.
- [x] `007/A2`: Evaluator context has criteria, conversation and boards text, no live notes.
- [x] `007/A3`: Scores 4, 4, 3, 4, 3, 3, 4, 4 give 66.
- [x] `007/A4`: One invalid answer is retried; two give `EVALUATION_FAILED`.
- [x] `007/A5`: `GET` evaluation for own `COMPLETED` session; 404 otherwise.
- [x] `007/A7`: `ABANDONED` session makes no evaluator call.
- [x] `007/A8`: A session left in `EVALUATING` at startup is evaluated.
- [x] `007/A9`: Manual: "Zakończ i oceń" shows 3.2, then 3.3 fully filled.
- [x] `007/A11`: Manual: an empty session that runs out of time shows 3.5.
- [x] `002/A6` (best score part, moved from T09 on 2026-11-24): `GET /api/tasks/available` returns `bestScore` 66 for a task with a `COMPLETED` session scored 66. Add the case to `apps/api/test/available-tasks.e2e-spec.ts`. Also fill `averageScore` in the admin task list (T10).

## Test boundaries

- Evaluation service with a fake `LlmClient` and real PostgreSQL.
- Score formula as a pure unit test.
- Result screen through Vitest with fixed data.

## Files and hotspots

- New `apps/api/src/evaluation`, end of session in `apps/api/src/harness`, end states of the session screen.

## Handoff

- Date: 2026-11-24
- Branch: ticket/T12-evaluation (from c9b2201)
- State: done and verified

### Behaviour
- When the session clock ends a session with `EVALUATING`, `EvaluationService.start` runs the evaluation in the background in the API process. The `session:end` acknowledgement does not wait for it (`007/R1`).
- One evaluator call through `LlmClient` (`purpose: 'evaluator'`, session `language`). Context: criteria (key and Polish name) and goals of the phases that ran (`startedAt` set), the task with its expected topics, the released requirements, the final board of each phase as text without a change list, the conversation per phase, level and language. No live notes (`007/R2`).
- The schema has one property per expected criterion (`{ score: integer 1 to 5, justification }`), plus `strengths` and `improvements`. Code checks exactly the expected keys, integer scores from 1 to 5, non-empty justifications and exactly 3 non-empty texts in each list. An invalid answer or a failed call is retried once (`007/R3`).
- Overall score `round((s - 1) / 4 * 100)` in `src/evaluation/score.ts` (`007/R4`).
- Success: `Evaluation` with `CriterionScore` rows (phase key, criterion key and name, score, justification, order), written in one transaction under a row lock, only while the session is still `EVALUATING`. Then `COMPLETED` and `session:status` (`007/R5`). Two failures: `EVALUATION_FAILED` and `session:status`; the conversation and the boards stay (`007/R6`). An unexpected error (for example an unknown phase key) also gives `EVALUATION_FAILED`, so the user never waits forever.
- `GET /api/sessions/:id/evaluation` returns `{ sessionId, overallScore, strengths, improvements, createdAt, phases: [{ key, name, criteria: [{ key, name, score, justification }] }] }` for an own `COMPLETED` session. Any other case gives 404 `Evaluation not found` (`007/R7`).
- An `ABANDONED` session (or any status other than `EVALUATING`) makes no evaluator call (`007/R9`).
- At start, sessions left in `EVALUATING` are evaluated again, one after the other (`007/R10`). A shutdown aborts the running evaluator calls; those sessions stay `EVALUATING` until the next start. An account delete during an evaluation discards the result.
- `GET /api/tasks/available` fills `bestScore` (`002/R5`). The admin task list fills `averageScore` (rounded average of all results on the task). `GET /api/sessions` fills `overallScore`.
- Without `OPENAI_API_KEY` the offline evaluator gives a fixed result marked "Tryb offline" or "Offline mode": score 3 on every criterion (50 of 100) and fixed strengths and things to improve in the session language. With the key, `OPENAI_EVALUATOR_MODEL` is required (90 s timeout per call).
- web: the session screen shows 3.2 "Oceniamy Twoją sesję" (the page can be closed; the result appears here and in the history), 3.3 the result ("X na 100", task, mode, level, language, "Mocne strony", "Do poprawy", criteria by phase with "n/5" and the justification, "Wróć na stronę główną"), 3.4 "Nie udało się ocenić sesji" (nothing is lost; no retry button yet) and 3.5 "Sesja porzucona" with the reason. It switches on `session:status` without a reload. The read-only board stays below every end state.

### Changed modules
- `apps/api/prisma/schema.prisma`, migration `20261124195724_add_evaluation`: `Evaluation` (unique `sessionId`, cascade from `Session`) and `CriterionScore` (cascade from `Evaluation`, unique `evaluationId` plus `criterionKey`). `CriterionScore.order` keeps the definition order; the spec data model does not list it.
- `apps/api/src/evaluation/` (new): `score.ts`; `evaluator.ts` (input type, expected criteria, schema, request builder, answer parser, `criterionKeysOf`); `evaluation.service.ts` (start, evaluate, restart at start, abort at shutdown, `resultOf`); `evaluation.controller.ts`; `evaluation.module.ts`.
- `apps/api/src/harness/harness.module.ts`: `EvaluationStarter` is `useExisting: EvaluationService`. `evaluation-starter.ts`: the placeholder class is removed. `board-translator.ts`: new `describeBoardContent(board)` (board text without changes); `describeBoard` uses it.
- `apps/api/src/sessions/sessions.service.ts`: `evaluationInput(sessionId)` and `evaluatingSessionIds()`. `readableBoard` gives a node without text an empty text.
- `apps/api/src/llm/`: `purpose: 'interviewer' | 'evaluator'`; `evaluatorModel` and a timeout per purpose in the OpenAI client; `OPENAI_EVALUATOR_MODEL` is required with a key; the offline evaluator; the test helper `evaluatorReply()`. The `FakeLlmClient` default answers evaluator requests with score 4 on every criterion.
- `apps/api/src/catalog/available-tasks.service.ts` (`bestScore`), `tasks-admin.service.ts` (`averageScore`), `apps/api/src/sessions/session-list.service.ts` (`overallScore`).
- `apps/web/src/session/SessionResult.tsx` (new). `apps/web/src/pages/SessionPage.tsx` uses it; the `session:end` acknowledgement no longer overwrites a status that a faster `session:status` already set. `apps/web/src/api.ts`: `EvaluationView`, `api.evaluation`.
- `.env.example`, `docker-compose.yml`: `OPENAI_EVALUATOR_MODEL`. `docs/api.md`: evaluation contract and behaviour, score fields, `session:status` values. `docs/architecture.md`: status, evaluator row, offline evaluator, the LLM client to Evaluation dependency.

### Tests
- `apps/api/src/evaluation/score.spec.ts`: `007/A3` "gives 66 for the scores 4, 4, 3, 4, 3, 3, 4, 4 (007/A3)", the bounds, rounding.
- `apps/api/src/evaluation/evaluator.spec.ts`: expected criteria; parser (valid answer, any key order, 10 invalid cases); request builder (`007/A2` unit part: criteria, goal, task, hidden notes, requirements, board without changes, conversation, level, language).
- `apps/api/test/evaluation.e2e-spec.ts` (real PostgreSQL and Redis, fake LLM, fake clock):
  - `007/A1`: "stores the result with one score per criterion, sets COMPLETED and emits session:status"; "acknowledges EVALUATING at once, then emits session:status COMPLETED with the stored result" (socket end with a pending evaluator answer); "returns at once and evaluates in the background".
  - `007/A2`: "has the criteria, the conversation, the board text and the released requirement, and no live notes".
  - `007/A4`: "retries one invalid answer and then stores the valid one"; "sets EVALUATION_FAILED and emits session:status after two invalid answers; conversation and board stay"; "counts a failed call (an error of the API) as an invalid answer"; "sets EVALUATION_FAILED and emits session:status after an unexpected error, for example an unknown phase".
  - `007/A5`: "returns the result of an own COMPLETED session, criteria grouped by phase"; "returns 404 for the COMPLETED session of another user"; "returns 404 for an own EVALUATING / EVALUATION_FAILED / ABANDONED session"; "returns 404 for an unknown session and 401 without login".
  - `007/A7`: "makes no evaluator call for a ABANDONED / IN_PROGRESS / COMPLETED session"; "makes no evaluator call when the session ends ABANDONED" (socket).
  - `007/A8`: "evaluates a session left in EVALUATING when the API starts". Shutdown: "stops a running evaluation when the app closes; the session stays EVALUATING for the next start".
  - Edge case: "discards the result when the account was deleted during the evaluation".
- `002/A6` best score: `apps/api/test/available-tasks.e2e-spec.ts` "shows the best score 66 for a task with a COMPLETED session scored 66, and null without a result (002/A6)".
- Admin average: `apps/api/test/admin-tasks.e2e-spec.ts` "gives the average overall score of the task results, rounded, and counts sessions without a result too" (58 and 71 give 65).
- Session list: `apps/api/test/session-list.e2e-spec.ts` "gives the overall score of a COMPLETED session and null for one without a result".
- Account delete: `apps/api/test/account.e2e-spec.ts` now creates a COMPLETED session with a result, and `rowsLeft()` counts `Evaluation` and `CriterionScore` rows.
- `apps/api/test/session-clock.e2e-spec.ts`: 6 checks changed because a session no longer stays `EVALUATING` (they accept `EVALUATING` or `COMPLETED`, and the second-end test waits for `COMPLETED` first).
- `apps/api/src/llm/llm.module.spec.ts` and `openai-llm.client.spec.ts`: the evaluator model is required and used; the offline evaluator in English and Polish.
- `apps/web/src/session/SessionResult.test.tsx`: 3.2, 3.3 (all parts), 3.3 load error with "Spróbuj ponownie", 3.4 without "Oceń ponownie", 3.5.
- `apps/web/src/pages/SessionPage.test.tsx`: "switches from 3.2 to 3.3 on session:status without a reload (007/A9)", "keeps 3.3 when the evaluation finished before the end acknowledgement arrived", "shows 3.4 when the evaluation fails". `SessionPage.clock.test.tsx`: new headings.

### Verification
- `pnpm --filter api test`: 171 of 171 passed (22 suites).
- `pnpm --filter api test:e2e` with `DATABASE_URL=.../productlab_t12` and `REDIS_URL=redis://localhost:6379/4`: 252 of 252 passed (20 suites), 3 runs in a row.
- `pnpm --filter api typecheck`: exit 0. `pnpm --filter api lint`: exit 0. `pnpm --filter api prisma:check`: "No difference detected." on `productlab_t12` and on a fresh database after `migrate deploy`.
- `pnpm --filter web test`: 163 of 163 passed (16 files). `pnpm --filter web typecheck`: exit 0. `lint`: exit 0. `build`: built (only the old chunk size warning).
- Coverage (jest `--coverage` on the unit tests): `src/harness` 95.0% of statements, 95.8% of lines; `board-translator.ts` 100% of lines; `src/evaluation/evaluator.ts` 100% of lines. The e2e suite covers `evaluation.service.ts`.
- Mutation checks on the evaluation e2e suite: one attempt instead of two (4 tests failed), no restart pickup (1 failed), evaluating any status (3 failed), live notes added to the context (1 failed).
- Manual `007/A9`: Playwright against `node dist/main.js` (port 3012, no `OPENAI_API_KEY`, so the offline evaluator) and Vite (port 5112). Register, quick start, "Zaczynamy", one message, "Zakończ", "Zakończ i oceń". The h1 sequence was "Oceniamy Twoją sesję", then "Wynik sesji": 3.2, then 3.3 with "50 na 100", the task, "System Design · Mid · język polski", 3 strengths, 3 things to improve, 3 criteria under "Projekt systemu" with "3/5" and a justification, and "Wróć na stronę główną". After a reload 3.3 stayed. At 375 px there was no horizontal scroll.
- Manual `007/A11`: an empty started session. I set `deadlineAt` to now plus 8 s in PostgreSQL, deleted `live-session:<id>` and restarted the api. The page reconnected and showed 3.5 "Sesja porzucona" with the reason and the link home. The database had `ABANDONED` and no `Evaluation` row.
- The UI prototype on claude.ai was not reachable. States 3.2, 3.3, 3.4 and 3.5 follow the spec text, not the artboards. The author should compare them.
- `/code-review` (medium) found 6 issues. All are fixed: a racy acknowledgement check in `session-clock.e2e-spec.ts`; an unexpected error left the session `EVALUATING` forever; a shutdown could wait minutes for evaluator calls (now they are aborted); unlimited parallel evaluations at start (now one by one); the LLM client to Evaluation dependency was not documented; `readableBoard` dropped node data fields.

### Open issues
- The offline evaluator (no key) stores a fixed result: score 3 everywhere, 50 of 100, texts marked "Tryb offline". It counts as a real result for `bestScore`, `averageScore`, `SOLVED` and progress. The author should confirm this choice. The other option was `EVALUATION_FAILED`.
- The evaluator model and its 90 s timeout wait for T02. Whether a real model gives exactly 3 strengths and the expected keys is not tested (T24). OpenAI strict mode has no item counts, so a model that gives 4 strengths fails the check and is retried.
- "Zobacz rozmowę i tablice" in 3.3 is not built (spec 008, T13). The read-only board stays below every end state instead.
- 3.4 has no "Oceń ponownie" (T16).
- In the end states the header still marks the last phase as active, because `session:status` does not update the phase list (since T07). Small.
- The context has the expected topics of the hidden notes and the released requirements, not the unreleased planned requirements. The spec says "task with hidden notes" and "released requirements"; I read it this way.
- TDD order: I wrote the request builder, the GET controller and the result component before some of their tests, so those tests passed on their first run. The mutation checks show that the e2e tests catch the main behaviours.

### For the next agents
- T16 (retry): `POST /api/sessions/:id/evaluation` can set `EVALUATION_FAILED` to `EVALUATING` (409 otherwise) and call `EvaluationService.start(sessionId)`. `saveResult` and `markFailed` already work only from `EVALUATING`. In the web, add the button to the `EVALUATION_FAILED` branch of `StatusCard` in `apps/web/src/session/SessionResult.tsx`; the screen then switches to 3.2 and 3.3 on `session:status`. In e2e tests, `llm.reply(...)` queues evaluator answers, and `evaluatorReply(keys, scores, extra)` builds them.
- T13 (history): `GET /api/sessions` items have `overallScore`. A `COMPLETED` item can open `/sessions/:id`, which shows 3.3. Add "Zobacz rozmowę i tablice" to `CompletedResult` in `SessionResult.tsx`.
- T14 (multi-phase): `expectedCriteria` takes the criteria of every phase with `startedAt`. Criterion keys must stay unique across phases, because the schema has one property per key. `describeBoardContent` and `readableBoard` handle only `data.text` (other `data` fields are kept); add the UI screen fields (`title`, `blocks`) to the translator. `EvaluationView.phases` lists phases in session order.
- T18 (progress): results are `Evaluation.overallScore` and `CriterionScore` (`criterionKey`, `criterionName`, `score`). `Evaluation.createdAt` is the result date.
- T21 (cache): a new result changes `bestScore`, `averageScore`, `overallScore` and progress. Delete those cache entries in `EvaluationService.saveResult`, after the transaction.
- Every app instance evaluates all `EVALUATING` sessions of the shared test database at start. The `FakeLlmClient` default gives a valid evaluation, so leftovers end `COMPLETED`. A suite that creates a second app instance and queues answers with `llm.reply` may see a leftover take the queued answer; pass a `defaultReply` instead (see the A8 test).
- A test that ends a session and then reads its status must accept `EVALUATING` or `COMPLETED`: with the fake LLM the evaluation runs at once.
