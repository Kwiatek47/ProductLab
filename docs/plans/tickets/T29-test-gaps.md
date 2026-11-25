---
id: T29
title: Missing tests and the harness coverage threshold
type: AFK
status: in-review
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

- [x] B1: e2e test for item 1 passes.
- [x] B2: e2e test for item 2 passes.
- [x] B3: unit test for item 3 passes.
- [x] B4: e2e or unit test for item 4 passes.
- [x] B5: `pnpm --filter api test -- --coverage` fails when the threshold is raised to 100% for a file under it, and passes at 80%. CI runs it.

## Test boundaries

- Jest unit and e2e tests, fake LLM and clock.

## Files and hotspots

- New test cases in `apps/api/test/sessions.e2e-spec.ts`, `board.e2e-spec.ts`, `evaluation.e2e-spec.ts`, `apps/api/src/harness/interviewer.spec.ts`; `apps/api/jest.config.js`; `.github/workflows/ci-cd.yml`. T28 changes the gateway and controllers, not these test files (it adds its own cases at the end of other suites).

## Handoff

- Date: 2026-11-25
- Branch: ticket/T29-test-gaps
- State: done and verified

### Behaviour
- `003`, edge case: `POST /api/sessions` without `taskId`, with no active task for the mode and level, gives 404 with message `no task` and creates no session. Now tested.
- `004/R5`: a `board:update` with 201 edges gives `VALIDATION_FAILED` and the board does not change. 200 edges are accepted. Now tested.
- `005/R12`: the current rule is "break the schema", not "cut". A note of exactly 120 characters is kept whole. A note of 121 characters makes the answer invalid: one retry, and after a second invalid answer the fallback sentence with no notes. Now tested.
- `007/R2`: the evaluator request of a Product Decomposition session that ran 3 phases asks for 8 criteria (all 3 phases, in phase order) and has the boards of all 3 phases as text. The session reaches `COMPLETED` with 8 `CriterionScore` rows. Now tested.
- `005/A13`, NFR15: `apps/api/jest.config.js` has a `coverageThreshold` of 80% lines and branches for `src/harness/board-translator.ts` and `src/harness/interview-plan.ts`. The CI `api` job runs `pnpm --filter api test --coverage`.

### Changed modules
- `apps/api/jest.config.js`: per-file coverage threshold. It applies only when Jest runs with `--coverage`.
- `.github/workflows/ci-cd.yml`: the `api` unit test step runs with `--coverage`.
- No production code changed. No bug found.

### Tests
- `apps/api/test/sessions.e2e-spec.ts`: `returns 404 "no task" without taskId when no active task matches the mode and level` (B1). It archives the active SYSTEM_DESIGN SENIOR tasks and restores them in `finally`. This is safe because e2e suites run one at a time (`maxWorkers: 1`).
- `apps/api/test/board.e2e-spec.ts`: `A3 ... for 201 edges` and `accepts 200 edges` (B2).
- `apps/api/src/harness/interviewer.spec.ts`: `keeps a note of exactly 120 characters whole` and `sends the fallback sentence with no notes after two answers with a note over 120 characters` (B3). The existing `rejects a note longer than 120 characters` covers the retry.
- `apps/api/test/evaluation.e2e-spec.ts`: `a Product Decomposition session that ran 3 phases (007/R2) > sends the criteria of all 3 phases (8 criteria) and the boards of all phases, and stores 8 scores` (B4).

How each new test was shown to fail (code changed briefly, then restored with `git checkout`):
- B1: message `no task` changed to `missing` in `sessions.service.ts`: the test failed (Expected "no task", Received "missing").
- B2: `BOARD_LIMITS.edges` set to 199: `accepts 200 edges` failed. Set to 201: `for 201 edges` failed.
- B3: `NOTE_MAX_LENGTH` set to 119: the 120-character test failed. Set to 121: the fallback test and the old reject test failed.
- B4: `evaluationInput` changed to pass only the last phase: the test failed.
- B5: board translator branch threshold raised to 100%: `pnpm --filter api test --coverage` exited 1 with "Coverage for branches (94.23%) does not meet ... threshold (100%)". At 80% it exited 0.

### Verification
- `pnpm --filter api test`: 24 suites, 219 of 219 tests passed.
- `pnpm --filter api test --coverage`: exit 0. board-translator.ts 100% lines, 94.23% branches. interview-plan.ts 100% lines, 100% branches.
- `pnpm --filter api typecheck`: exit 0.
- `pnpm --filter api lint`: exit 0.
- e2e on an own database and Redis db (`productlab_t29`, `redis://localhost:6379/9`), after `prisma migrate deploy`: 25 suites, 324 of 324 tests passed (320 before this ticket).

### Open issues
- The command in B5, `pnpm --filter api test -- --coverage`, does not work with pnpm 10: pnpm passes the `--` to Jest, and Jest reads `--coverage` as a test path pattern ("No tests found"). The working command is `pnpm --filter api test --coverage`. CI uses it. The same applies to other Jest flags such as `-t`: pass them without `--`. The "Single test" line in `CLAUDE.md` works only because a path pattern after `--` still matches. The author may want to note this in `CLAUDE.md`.

### For the next agents
- To check the harness coverage locally: `pnpm --filter api test --coverage`. A plain `pnpm --filter api test` does not check the threshold.
- New harness files are not under the threshold. Add them to `coverageThreshold` in `apps/api/jest.config.js` if they must keep 80%.
