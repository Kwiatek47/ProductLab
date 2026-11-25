---
id: T16
title: Evaluation retry
type: AFK
status: in-review
iteration: 2
wave: 5
group: W5-A
blocked_by: [T12, T13]
specs: ["007"]
stories: ["007/US3"]
integration: ""
---

# T16: Evaluation retry

## Goal

When an evaluation fails, the user retries it from the failed state or from history, and gets the result without losing any work.

## Scope

- Spec requirements: `007/R8`.
- api: `POST /api/sessions/:id/evaluation` with 202 and 409.
- web: "Oceń ponownie" in state 3.4 and "Ponów" in the history list.

## Out of scope

- Admin retry of other users' evaluations (dropped by the author).

## Acceptance criteria

- [x] `007/A6`: `POST` on `EVALUATION_FAILED` returns 202 and leads to `COMPLETED`; on `COMPLETED`, 409.
- [x] `007/A10`: Manual: with a fake LLM that fails twice, state 3.4 appears and "Oceń ponownie" leads to 3.3.

## Test boundaries

- Endpoint through supertest with a fake `LlmClient` and real PostgreSQL.

## Files and hotspots

- `apps/api/src/evaluation`, state 3.4 and the history tab in `apps/web`.

## Handoff

- Date: 2026-11-25
- Branch: ticket/T16-evaluation-retry (from 497d2b0, then merged `claude/dazzling-fermi-8j2bpc` at 570be4f with T14 and T22)
- State: done and verified

### Behaviour
- `POST /api/sessions/:id/evaluation` on an own `EVALUATION_FAILED` session sets `EVALUATING`, sends `session:status` `EVALUATING`, starts a new evaluation in the background and returns 202 with an empty body (`007/R8`). The same `saveResult` as the first evaluation stores the result, so the progress, available-task and admin-list cache entries are deleted as before (`008/R5`, `002/R9`).
- Any other status gives 409 `Only a failed evaluation can be retried`. Another user's session or an unknown id gives 404 `Session not found`. No login gives 401.
- The status changes in one conditional `updateMany` (`id`, `userId`, `status: EVALUATION_FAILED`). Of two retries at the same time (double click, two tabs) one gets 202 and one gets 409, and only one evaluator call runs.
- A retry that fails twice again gives `EVALUATION_FAILED` again, and the user can retry once more. The conversation, the boards and the requirements stay.
- web, state 3.4: "Oceń ponownie" next to "Zobacz rozmowę i tablice" and "Wróć na stronę główną". Only the server's `session:status` (or the state after a reconnect) changes the screen. After a 202, or a 409 from a retry in another tab, the button stays blocked until that status comes. Another error shows "Nie udało się ponowić oceny. Spróbuj jeszcze raz." and the button works again.
- web, tab "Historia": an `EVALUATION_FAILED` item has the label "Ocena nieudana" and a "Ponów" button next to the item link (a button cannot be inside the link). After a 202 the item shows "Oceniamy" at once and the page loads again; the existing 10 s polling then shows the result. A 409 loads the page again without an error. Another error shows "Nie udało się ponowić oceny.". Each item's button is blocked only while its own request runs. Below `sm` the button sits under the row, so the title keeps its width at 360 px.

### Changed modules
- `apps/api/src/sessions/sessions.service.ts`: `retryEvaluation(userId, sessionId)`, the conditional status change with the 404 and 409 checks.
- `apps/api/src/evaluation/evaluation.service.ts`: `retry(userId, sessionId)`: status change, `session:status` EVALUATING, `start`. `evaluation.controller.ts`: `POST` with `@HttpCode(202)`.
- `apps/web/src/api.ts`: `api.retryEvaluation`. `apps/web/src/session/SessionResult.tsx`: `RetryEvaluation` in the `EVALUATION_FAILED` branch of `StatusCard`. `apps/web/src/home/HistoryTab.tsx`: "Ponów", the `retrying` set, the `retryFailed` alert.
- `apps/web/src/test-helpers.ts` and `apps/web/src/home/home-test-helpers.tsx`: a route may return `Promise<Response>`, for requests that a test answers later. Types only; `stubFetch` already wrapped the answer in `Promise.resolve`.
- `docs/api.md`: the `POST /api/sessions/:id/evaluation` contract and `session:status` after a retry. `docs/architecture.md`: status line.

### Tests
- `apps/api/test/evaluation.e2e-spec.ts`, describe "POST /api/sessions/:id/evaluation, the retry (007/A6, R8)" (supertest, real PostgreSQL and Redis, `FakeLlmClient`; each session first fails twice through the fake LLM):
  - `007/A6`: "returns 202 for an own EVALUATION_FAILED session and leads to COMPLETED with the result (007/A6)" and "returns 409 for an own COMPLETED / EVALUATING / IN_PROGRESS / CREATED / ABANDONED session, changes nothing and calls no evaluator (007/A6)".
  - Also: "keeps the conversation, the board and the requirement of the session (007/US3)"; "shows the new result in the progress of the user, also after a cached read (spec 008/R5)"; "returns 404 for the EVALUATION_FAILED session of another user and changes nothing"; "returns 404 for an unknown session and 401 without login"; "runs one evaluation for two retries at the same time (a double click or two tabs)"; "sets EVALUATION_FAILED again when the retry fails twice; another retry is possible".
- `apps/web/src/pages/SessionPage.test.tsx`: `007/A10` (automated part) "goes from 3.4 to 3.2 after "Oceń ponownie" and session:status, then to 3.3 (007/A10)"; "shows 3.4 with "Oceń ponownie" again when the retry failed before its acknowledgement arrived".
- `apps/web/src/session/SessionResult.test.tsx`: 3.4 with "Oceń ponownie" (replaces the T12 test "without the retry button"); one request and a blocked button after 202; no error for 409; error and enabled button after 500.
- `apps/web/src/home/HistoryTab.test.tsx`: "Ponów" only next to a failed evaluation; "Oceniamy" and then the result; the filter "Ocena nieudana" drops the retried item; an older refresh in flight does not bring the old status back; no error after 409; error after 500; per-item blocking.

### Verification
- Before the merge: `pnpm --filter api test` 176 of 176 (23 suites). `pnpm --filter api test:e2e` (`productlab_t16`, `redis://localhost:6379/10`) 308 of 308 in 6 full runs in a row (see "Open issues" for the one failed run before them). `pnpm --filter web test` 206 of 206 in 7 full runs (one earlier run failed, see "Open issues").
- After the merge of `claude/dazzling-fermi-8j2bpc` (570be4f, T14 and T22): `pnpm --filter api test` 214 of 214 (24 suites). `pnpm --filter api test:e2e` 319 of 319 (25 suites), 2 runs in a row. `pnpm --filter api typecheck` and `lint`: exit 0. `pnpm --filter api prisma:check`: "No difference detected." (`migrate deploy`: no pending migrations; no schema change). `pnpm --filter web test` 228 of 228 (20 files). `pnpm --filter web typecheck` and `lint`: exit 0. `pnpm --filter web build`: built.
- RED first: the first api test failed with 404 (no route); the web tests failed because the button did not exist; the review-fix tests failed before their fixes.
- Mutation checks, each made tests fail: no `userId` in the conditional update (404 test); check-then-update instead of one conditional update (double click test); no `session:status` EVALUATING (3 tests); no `start` (5 tests); the session screen setting EVALUATING on the 202 without a status guard (page test, version before the review); no page reload after "Ponów" (3 history tests).
- Manual `007/A10`, run before and after the merge: Playwright against `node apps/api/dist/main.js` (port 3016, no `OPENAI_API_KEY`, so the offline evaluator) and Vite (port 5116). A real session (start, one message, end) got its offline result. The offline evaluator never fails, so to get a failed evaluation in the real app I deleted its `Evaluation` row and set `EVALUATION_FAILED` in PostgreSQL. This is the state that two failed evaluator answers leave. After a reload the screen showed 3.4 "Nie udało się ocenić sesji" with "Oceń ponownie". A click gave the h1 sequence "Nie udało się ocenić sesji", "Oceniamy Twoją sesję", "Wynik sesji" with "50 na 100". PostgreSQL had `COMPLETED`, one `Evaluation` row and the same 3 messages. In "Historia" the item showed "Ocena nieudana" and "Ponów"; a click gave the labels "Ocena nieudana", "Oceniamy", "50/100", and no "Ponów" was left. Two parallel POSTs gave 202 and 409 and one result. A POST on `COMPLETED` gave 409. At 360 px, 3.4 and the history had no horizontal scroll, and "Oceń ponownie" led to the result.
- The UI prototype on claude.ai was not reachable. The button texts follow the spec text (007 "3.4", 008 "Ocena nieudana · Ponów"), not the artboards. The author should compare them.
- `/code-review` (medium) found 8 items. Fixed: the session screen could stay on 3.2 when a fast second failure arrived before the 202 (now only the server status changes the screen); a history refresh in flight could bring the old status back; one shared `retrying` slot for all items; 409 shown as an error in both places; the retried item stayed in the "Ocena nieudana" filter; an old comment about T16. Not changed: see "Open issues".

### Open issues
- A retry that arrives while the API shuts down returns 202 and leaves the session `EVALUATING`; the next start evaluates it (`007/R10`). This is the same rule as for any evaluation that a shutdown stops. It is in `docs/api.md`.
- `EvaluationService.start` ignores a session that still has an entry in `running`. In theory a retry could land after `markFailed` and before the `finally` that removes the entry; the session would then wait in `EVALUATING` until the next start. In practice the entry is removed in the same run of microtasks in which `markFailed` returns, before the client can learn the new status, so I did not change `start`. No test covers this.
- Test isolation (exists since T12): a session left in `EVALUATING` in the shared test database (for example after an interrupted run, a mutation check or a manual change) is evaluated when a suite starts its app, and it can take an answer that a test queued with `llm.reply`. I reproduced this: with 5 leftover `EVALUATING` sessions, the T12 test "stores the result with one score per criterion, sets COMPLETED and emits session:status" failed. My first full e2e run after the mutation checks failed once in `evaluation.e2e-spec.ts` for this reason (the "no `start`" mutation left the sessions). Normal runs leave no `EVALUATING` session (I counted 0).
- One full `pnpm --filter web test` run before the merge failed one test once. I did not capture which test. 7 later full runs and 10 runs of the changed files passed. Probably a timing-sensitive test under load; not reproduced.
- In 3.4 both "Oceń ponownie" and "Zobacz rozmowę i tablice" use the primary style. I did not change the shared link style (layout belongs to T22). The author may want the details link as a secondary button there.
- TDD order: I wrote the 404 and 409 paths of the endpoint in the same GREEN step as the 202 path, so their tests passed on the first run. The mutation checks show that the tests catch them.

### For the next agents
- `EvaluationService.retry(userId, sessionId)` and `SessionsService.retryEvaluation(userId, sessionId)` are the retry entry points. The web client is `api.retryEvaluation(sessionId)`.
- The session screen gets the new status only from `session:status` or from the state after a reconnect. `SessionResult` has no callback to the page.
- Test helpers: `stubFetch` and `stubHome` routes may return `Promise<Response>`, to answer a request later.
- T25: the tests above cover `007/A6` and `007/A10`. The manual A10 step needs a failed evaluation, which the offline evaluator never gives; set it in PostgreSQL as described in "Verification".
