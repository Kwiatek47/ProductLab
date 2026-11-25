---
id: T29
title: Missing tests and the harness coverage threshold
type: AFK
status: todo
iteration: 2
wave: 7
group: W7-A
blocked_by: []
specs: ["003", "004", "005", "007"]
stories: []
integration: ""
---

# T29: Missing tests and the harness coverage threshold

Gap ticket from the T25 spec review on 2026-11-25. The code exists; these behaviours have no test, and NFR15 is not enforced.

## Goal

Each behaviour below has a test, and CI fails when the coverage of the board translator or the interview plan drops under 80% (`005/A13`, NFR15).

## Scope

1. `003`, edge case: `POST /api/sessions` without `taskId` when no active task matches the mode and level gives 404 `no task` (code: `apps/api/src/sessions/sessions.service.ts`).
2. `004/R5`: a board with 201 edges gives `VALIDATION_FAILED`, 200 edges is accepted.
3. `005/R12`: an interviewer note over 120 characters breaks the schema (retry, then fallback) or is cut, as the code does; the test proves the current rule.
4. `007/R2`: the evaluator request of a Product Decomposition session that ran 3 phases has the criteria of all 3 phases (8 criteria) and the boards of all phases.
5. `005/A13`: `apps/api/jest.config.js` has a `coverageThreshold` of 80% lines and branches for `src/harness/board-translator.ts` and `src/harness/interview-plan.ts`, and the `api` CI job runs the unit tests with coverage.

## Out of scope

- New behaviour. If a test shows a bug, note it in the handoff and fix it here only if it is small.

## Acceptance criteria

- [ ] B1: e2e test for item 1 passes.
- [ ] B2: e2e test for item 2 passes.
- [ ] B3: unit test for item 3 passes.
- [ ] B4: e2e or unit test for item 4 passes.
- [ ] B5: `pnpm --filter api test -- --coverage` fails when the threshold is raised to 100% for a file under it, and passes at 80%. CI runs it.

## Test boundaries

- Jest unit and e2e tests, fake LLM and clock.

## Files and hotspots

- New test cases in `apps/api/test/sessions.e2e-spec.ts`, `board.e2e-spec.ts`, `evaluation.e2e-spec.ts`, `apps/api/src/harness/interviewer.spec.ts`; `apps/api/jest.config.js`; `.github/workflows/ci-cd.yml`. T28 changes the gateway and controllers, not these test files (it adds its own cases at the end of other suites).

## Handoff

Filled by `/handoff` when the ticket is done.
