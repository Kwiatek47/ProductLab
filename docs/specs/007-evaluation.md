# 007: Session evaluation

- Status: `implemented`
- Date: 2026-11-24
- Features from [product.md](../product.md): F7
- Requirements from [requirements.md](../requirements.md): FR10 (evaluation part), FR11, NFR6, NFR17

## Goal

After the session the user gets a fair score with concrete feedback, produced by a separate evaluator, and can retry when the evaluation fails.

## Scope

Background evaluation, the evaluator call, score calculation, result storage, the evaluating, result, failed and abandoned screens, retry.

## Out of scope

- History list and progress (spec 008).

## User stories

1. US1: As a user I want my session evaluated in the background, so that I can close the page.
2. US2: As a user I want a score from 0 to 100, a score from 1 to 5 with a justification for each criterion, 3 strengths and 3 things to improve.
3. US3: As a user I want to retry an evaluation that failed, without losing my work.
4. US4: As a user I want to know why an empty session got no score.

## Functional requirements

- R1: When a session gets status `EVALUATING` (spec 005, R17), the evaluation starts in the background in the API process. The user does not wait on an open request.
- R2: One evaluator call through `LlmClient`. Context: criteria of the phases the session ran (product.md), phase goals, task with hidden notes, released requirements, the conversation, the boards of all phases as text (board translator), level and language. Not the live notes (architecture.md, decision log).
- R3: The answer must match the schema: one item per expected criterion (key, score 1 to 5 as an integer, justification), exactly 3 strengths, exactly 3 things to improve, all in the session language. On failure, retry once.
- R4: Code calculates the overall score: `round((s - 1) / 4 * 100)`, `s` is the average criterion score.
- R5: On success the server stores `Evaluation` and its `CriterionScore` rows (with criterion key and name), sets `COMPLETED` and emits `session:status`.
- R6: On a second failure the status becomes `EVALUATION_FAILED` and `session:status` is emitted. Conversation and boards stay.
- R7: `GET /api/sessions/:id/evaluation` returns the result of an own `COMPLETED` session. Other statuses or another user's session: 404.
- R8: `POST /api/sessions/:id/evaluation` on an own `EVALUATION_FAILED` session sets `EVALUATING`, starts a new evaluation and returns 202. Other statuses: 409.
- R9: An `ABANDONED` session is never evaluated.
- R10: An evaluation that was running during an API restart starts again after the restart.

## User interface

Page "Sesja: stany":
- "3.2 Ocenianie · EVALUATING": "Oceniamy Twoją sesję", the user can close the page; the result appears in history.
- "3.3 Wynik · COMPLETED": score "X na 100", task, mode, level, language, "Mocne strony", "Do poprawy", criteria grouped by phase with score and justification, "Wróć na stronę główną", "Zobacz rozmowę i tablice" (spec 008).
- "3.4 Błąd oceny · EVALUATION_FAILED": message that nothing is lost, "Oceń ponownie" (retry), "Wróć na stronę główną".
- "3.5 Porzucona · ABANDONED": "Sesja porzucona" with the reason, "Wróć na stronę główną".
- The session screen switches between these states on `session:status`, without a reload.

## Contracts

### Data model

- `Evaluation`: id, sessionId (unique), overallScore, strengths (list of 3), improvements (list of 3), createdAt.
- `CriterionScore`: id, evaluationId, phaseKey, criterionKey, criterionName, score, justification.

### REST API

`GET /api/sessions/:id/evaluation`, `POST /api/sessions/:id/evaluation`, as in [api.md](../api.md).

### External calls (OpenAI, ElevenLabs)

Evaluator: one OpenAI call per session through `LlmClient`, structured output with the schema in R3.

## Edge cases and errors

- The answer has a criterion that is not expected, or misses one: schema failure.
- Retry while `EVALUATING`: 409.
- The user deletes the account during an evaluation: the evaluation result is discarded.

## Acceptance criteria

- [ ] A1 (R1, R5): With a fake LLM, ending a session leads to `COMPLETED`, stored scores and a `session:status` event, while the end request returned at once.
- [ ] A2 (R2): The evaluator context has the criteria of the phases run, the conversation and the boards text, and no live notes.
- [ ] A3 (R4): Scores 4, 4, 3, 4, 3, 3, 4, 4 give an overall score of 66.
- [ ] A4 (R3, R6): One invalid answer is retried; two invalid answers give `EVALUATION_FAILED`.
- [ ] A5 (R7): `GET` evaluation returns the result for an own `COMPLETED` session and 404 for another user's session or a session without a result.
- [ ] A6 (R8): `POST` evaluation on `EVALUATION_FAILED` returns 202 and leads to `COMPLETED`; on `COMPLETED` it returns 409.
- [ ] A7 (R9): An `ABANDONED` session makes no evaluator call.
- [ ] A8 (R10): A session left in `EVALUATING` at startup is evaluated.
- [ ] A9 (UI): Manual: after "Zakończ i oceń" the screen shows state 3.2, then 3.3 with all parts filled.
- [ ] A10 (UI, iteration 2): Manual: with a fake LLM that fails twice, state 3.4 appears, and "Oceń ponownie" leads to 3.3.
- [ ] A11 (UI): Manual: a session that runs out of time with no activity shows state 3.5.

## Open questions

- None.
