---
id: T12
title: Evaluation and result view
type: AFK
status: in-progress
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

- [ ] `007/A1`: Ending a session leads to `COMPLETED`, stored scores and `session:status`; the end request returns at once.
- [ ] `007/A2`: Evaluator context has criteria, conversation and boards text, no live notes.
- [ ] `007/A3`: Scores 4, 4, 3, 4, 3, 3, 4, 4 give 66.
- [ ] `007/A4`: One invalid answer is retried; two give `EVALUATION_FAILED`.
- [ ] `007/A5`: `GET` evaluation for own `COMPLETED` session; 404 otherwise.
- [ ] `007/A7`: `ABANDONED` session makes no evaluator call.
- [ ] `007/A8`: A session left in `EVALUATING` at startup is evaluated.
- [ ] `007/A9`: Manual: "Zakończ i oceń" shows 3.2, then 3.3 fully filled.
- [ ] `007/A11`: Manual: an empty session that runs out of time shows 3.5.
- [ ] `002/A6` (best score part, moved from T09 on 2026-11-24): `GET /api/tasks/available` returns `bestScore` 66 for a task with a `COMPLETED` session scored 66. Add the case to `apps/api/test/available-tasks.e2e-spec.ts`. Also fill `averageScore` in the admin task list (T10).

## Test boundaries

- Evaluation service with a fake `LlmClient` and real PostgreSQL.
- Score formula as a pure unit test.
- Result screen through Vitest with fixed data.

## Files and hotspots

- New `apps/api/src/evaluation`, end of session in `apps/api/src/harness`, end states of the session screen.

## Handoff

Filled by `/handoff` when the ticket is implemented.
