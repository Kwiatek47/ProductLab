---
id: T07
title: Session clock, end and resume
type: AFK
status: in-review
iteration: 1
wave: 2
group: W2-B
blocked_by: [T05]
specs: ["005"]
stories: ["005/US6", "005/US7"]
integration: ""
---

# T07: Session clock, end and resume

## Goal

The session has a hard time limit with a warning, the user can end it, an empty session is abandoned, and a refresh, a lost connection or an API restart never stops the clock.

## Scope

- Spec requirements: `005/R15` to `005/R18`.
- api: deadline timers rebuilt from Redis timestamps, `timer:warning`, end by deadline and by `session:end`, `EVALUATING` or `ABANDONED`, `session:status`, rebuilding timers after a restart.
- web: header with phase clock, session clock and "Zakończ"; warning banner and orange clock (state 2.5); thinking dots with Send disabled; reconnect banner with disabled actions (state 2.4); confirmation dialog (state 3.1); after the end, a simple placeholder until T12 adds the result states.

## Out of scope

- Phase timer and phase changes (T14). Evaluation and result screens (T12).

## Acceptance criteria

- [x] `005/A11`: `timer:warning` 5 minutes before the deadline; deadline gives `EVALUATING`; `session:end` ends the session; an empty session gives `ABANDONED` at the deadline and after `session:end`.
- [x] `005/A12`: After an API restart in a test, deadline and timers are rebuilt from Redis.
- [x] `005/A15`: Manual: refresh and a cut network resume the session with the clock running.
- [x] `005/A20`: Manual: state 2.5 and state 3.1 behave as described.

## Test boundaries

- Timers through the harness with a fake clock.
- Restart: create a new Nest app instance in the test against the same Redis.
- Gateway events through `socket.io-client`.

## Files and hotspots

- `apps/api/src/harness` (timers), `apps/api/src/sessions` (status changes), session screen header in `apps/web`.
- Shares files with T06 and T08. Merge after T06.

## Handoff

- Date: 2026-11-24
- Branch: ticket/T07-session-clock (commits on 9861a77)
- State: done and verified

### Behaviour
- `timer:warning` with `secondsLeft: 300` comes 5 minutes before the deadline (`005/R15`). It is sent once. After a restart inside the last 5 minutes it is not sent again; the web shows the warning from `deadlineAt`.
- At the deadline the session ends (`005/R15`). `session:end` ends it on the user's request (`005/R16`). It is allowed only in `IN_PROGRESS`, else `INVALID_STATE`. A payload with fields gives `VALIDATION_FAILED`. The acknowledgement data is the full state after the end.
- The end sets `EVALUATING`, or `ABANDONED` when the session has no user message and no board element. It sets `endedAt`, ends the active phase (`DONE`, `endedAt`), deletes the Redis live state and emits `session:status` (`005/R17`).
- The end runs on the session queue. A running interviewer answer is dropped, and `agent:thinking` false is sent (spec 005, "Edge cases").
- A row lock (`SELECT ... FOR UPDATE` on `Session`) orders `message:send` against the end. A message is either counted by the end or rejected with `INVALID_STATE`.
- A failed end rejects (the `session:end` ack is `INTERNAL_ERROR`) and keeps the deadline. A failed end at the deadline runs again 5 seconds later.
- When the API starts, the timers of all sessions in progress are rebuilt from the Redis deadlines, or from `Session.deadlineAt` when Redis lost them (`005/R18`). A deadline that passed while the API was down ends the session at once.
- web: the header shows the "Faza" and "Sesja" clocks (mm:ss, counted from `endsAt` and `deadlineAt`) and "Zakończ". State 2.5: the banner "Ostatnie 5 minut sesji…" and an orange session clock, after `timer:warning` or when 5 minutes or less are left. "Wyślij" (and Enter) is disabled while the agent thinks. State 2.4: on `disconnect` the banner "Utracono połączenie…" shows, "Wyślij", "Zakończ" and "Zakończ i oceń" are disabled, and the clock keeps running. The banner goes after the next `session:join`. State 3.1: "Zakończ" opens "Zakończyć sesję?" with "Wróć do rozmowy" and "Zakończ i oceń". After the end a placeholder shows "Sesja zakończona" (the evaluation runs) or "Sesja zakończona bez oceny" (`ABANDONED`), with a link home.

### Changed modules
- `apps/api/src/common/timers.ts`: new `Timers` port (`at(time, callback)` returns a cancel function) and `SystemTimers` (setTimeout). Registered in `CommonModule`.
- `apps/api/src/common/fake-clock.ts`: `FakeClock` is a clock and timers. `advance()` runs the due timers in time order. `test/test-app.ts` re-exports it and overrides `Timers` with it when a `FakeClock` is passed.
- `apps/api/src/harness/session-clock.ts`: new `SessionClock` service: `track`, `cancel`, `end`, rebuild in `onApplicationBootstrap`, cleanup in `onModuleDestroy`.
- `apps/api/src/harness/session-lifecycle.ts`: new port `SessionLifecycle` (`endSession`, `liveDeadlines`), implemented by `SessionsService`. It is separate from `InterviewSessions`, so the existing fakes did not change.
- `apps/api/src/harness/evaluation-starter.ts`: new port `EvaluationStarter` with the placeholder `PendingEvaluationStarter` (it only logs).
- `apps/api/src/harness/harness.service.ts`: new `interrupt(sessionId, task)`. It drops the running or waiting turn, turns `agent:thinking` off and runs the task on the session queue.
- `apps/api/src/harness/harness.module.ts`: provides `SessionClock`, `SessionLifecycle` and `EvaluationStarter`. Exports `SessionClock`.
- `apps/api/src/sessions/sessions.service.ts`: `endSession`, `liveDeadlines`, the row lock in `addUserMessage`, helpers `lockSession` and `hasNodes`.
- `apps/api/src/events/event-bus.ts`: `timer:warning` in the `SessionEvent` union.
- `apps/api/src/realtime`: the `session:end` handler, `validateNoPayload`, and `track` after `session:start`.
- `apps/api/jest.e2e.config.js`: `maxWorkers: 1`. Every app instance rebuilds the timers of all sessions in progress in the shared test database, so parallel suites with different clocks would end each other's sessions.
- `apps/web/src/session-time.ts` (new): `useSessionTime`, `isWarning`, `formatClock`. `pages/SessionClocks.tsx` (new), `pages/EndSessionDialog.tsx` (new), `pages/SessionPage.tsx` (header, banners, dialog, placeholder, Send disabled).
- Docs: `docs/api.md` (`session:end`, `timer:warning`, end rules, implemented list) and `docs/architecture.md` (status, "Session clock" row in the harness table, `Timers` in "Scaling path").

### Tests
- `apps/api/test/session-clock.e2e-spec.ts` (socket.io-client, real PostgreSQL and Redis, fake clock):
  - `005/A11`: "emits timer:warning with 300 seconds left 5 minutes before the deadline", "sets EVALUATING at the deadline, ends the phase and clears the live state", "sets ABANDONED at the deadline when the session has no user message and no board element", "sets EVALUATING when the board has an element but the user sent no message", "ends the session: EVALUATING in the acknowledgement and in session:status", "gives ABANDONED for an empty session", "gives INVALID_STATE for a second end, and the deadline later emits nothing", "gives VALIDATION_FAILED for a payload with fields, and the session continues", "gives INVALID_STATE for a CREATED session and before session:join".
  - `005/A12` (a new Nest app instance against the same Redis and database): "rebuilds the warning and the deadline from Redis in a new app instance", "rebuilds the deadline from PostgreSQL when Redis lost the live state", "starts with the PostgreSQL deadline when a session has no live state and no active phase", "ends a session whose deadline passed while the API was down".
- `apps/api/src/harness/session-clock.spec.ts` (no database, `FakeClock`, `FakeLlmClient`): warning time, end at the deadline, `ABANDONED` without evaluation, a user end cancels the timers, nothing for an ended session, "drops the answer of an interviewer call that runs at the deadline, and stops the thinking indicator", rebuild after a restart (3 cases), failed end (2 cases), `cancel`, module stop.
- `apps/api/src/common/timers.spec.ts`: `SystemTimers` and `FakeClock`.
- `apps/web/src/pages/SessionPage.clock.test.tsx` (behaviour of `005/A15` and `005/A20` in jsdom): clocks count down, no clocks before the start, warning after `timer:warning` with an orange clock, warning from the deadline after a refresh, Send disabled while the agent thinks, reconnect banner with disabled actions and a running clock, dialog cancel, dialog confirm disabled while disconnected, the end shows the placeholder, `ABANDONED` from `session:status`.

### Verification
- `pnpm --filter api test`: 64 of 64 passed (12 suites).
- `pnpm --filter api test:e2e` with `DATABASE_URL=.../productlab_t07` and `REDIS_URL=redis://localhost:6379/7`: 83 of 83 passed (8 suites), 3 runs in a row.
- `pnpm --filter api typecheck`: exit 0. `pnpm --filter api lint`: exit 0. `pnpm --filter api prisma:check`: "No difference detected." No migration was needed.
- Harness coverage (`jest --coverage` on `src/harness`): 90.1% of statements, 91.8% of lines. `session-clock.ts`: 100% of lines.
- `pnpm --filter web test`: 41 of 41 passed (5 files). `pnpm --filter web typecheck`: exit 0. `pnpm --filter web lint`: exit 0. `pnpm --filter web build`: built.
- Mutation checks: without the rebuild at start, 3 e2e tests failed. Without the empty-session rule, 2 failed. Without turning thinking off in `interrupt`, 1 unit test failed. With the old `liveDeadlines` (it throws for a session without an active phase), the API did not start and the suite failed.
- Manual (`005/A15`, `005/A20`), Playwright against `node dist/main.js` (offline interviewer) and the Vite dev server. I ran it again on the final code with the same result:
  - Start: both clocks 15:00, and 14:58 after 2.5 s. After a page reload the clock went on (14:57). It did not reset.
  - State 3.1: "Zakończ" opened "Zakończyć sesję?". "Wróć do rozmowy" closed it. "Zakończ i oceń" showed "Sesja zakończona / Oceniamy Twoją sesję…". At 360 px there was no horizontal scroll.
  - State 2.4: I stopped the api process. The banner showed, "Wyślij" and "Zakończ" were disabled, and the clock went from 15:00 to 14:57 in 3 s.
  - API restart: I set the deadline to now + 5 min 12 s in PostgreSQL and Redis and started the api again. The page reconnected by itself, the banner went away, and the clock showed 05:09. About 12 s later `timer:warning` arrived: the banner "Ostatnie 5 minut sesji…" and the orange clock (state 2.5).
  - Deadline: I stopped the api, set the deadline to now + 6 s and started it again. The page showed "Sesja zakończona", and the database had `EVALUATING` with `endedAt` set.
  - I did not see the thinking dots in the browser, because the offline interviewer answers at once. The Vitest test covers the dots with Send disabled.
- The UI prototype on claude.ai was not reachable. States 2.4, 2.5 and 3.1 follow the spec text, not the artboards. The author should compare them.
- `/code-review` (medium) found 6 issues. Fixed: a failed end lost the timers and acknowledged ok; a message at the moment of the end could be saved into an `ABANDONED` session; one broken session could stop the API at start; the `session:end` payload was not validated; the dialog could confirm while disconnected. Not fixed: clock skew (see "Open issues").

### Open issues
- Clock skew: the web counts down with the browser clock against server timestamps. A wrong device clock shows a wrong time and an early or late local warning. The server still ends the session at the right time. A fix needs the server time in the state, which is a contract change. The author decides.
- The warning arrives when the client clock shows about 05:01, because the clock rounds seconds up. Cosmetic.
- e2e tests now run one suite at a time (`maxWorkers: 1`). The full e2e run took 6 to 10 s.
- The end does not save a live board yet: before T06, boards live only in PostgreSQL. See the T06 note below.
- I wrote the first 10 `SessionClock` unit tests in one step, not one at a time as `/tdd` asks.

### Integration with T06, T09, T10, T19 (merge of c78cadf)
- One `Timers` port (`schedule(delayMs, callback)`) and one `FakeClock` (`advance`, then `await settle()`), both from T06. `SessionClock` uses them. My `common/timers.spec.ts` was dropped; T06's `fake-clock.spec.ts` covers the fake.
- `endSession` calls `BoardsService.saveBoards` before the emptiness check, and after the end deletes `live-session:<id>` and `live-board:<id>` (`forgetLiveStates`). Test: "saves the live board before the end, so a board element is not ABANDONED, and clears the live board".
- After a successful end, `SessionClock` calls `HarnessService.stop`, so the seen board and a pending own turn are forgotten. Unit test: "forgets a pending own turn of the harness after the end".
- Account delete calls `SessionClock.cancel` for each session. Test: "stops the session timers when the account is deleted".
- web: the board is read only while the connection is lost (test "makes the board read only while the connection is lost (state 2.4)"). After the end, the placeholder shows the read-only board below it (T06 test "shows a read-only board without a palette when the session ended").
- Verification after the merge: api unit 93 of 93; api e2e 172 of 172 (15 suites), 3 runs in a row; `prisma:check` "No difference detected."; api typecheck and lint exit 0; web 114 of 114; web typecheck, lint and build pass (build warns about a chunk over 500 kB).
- Open: a `board:update` that arrives while the end runs is not ordered by the row lock. It can be lost, or leave a `live-board:<id>` key until the TTL.

### For the next agents
- T12: replace the `EvaluationStarter` provider in `HarnessModule`, for example `{ provide: EvaluationStarter, useExisting: EvaluationService }`. `start(sessionId)` is called once, only for `EVALUATING`, after `session:status` is published. It must return at once. T07 does not restart evaluations of sessions left in `EVALUATING` by a restart; T12 should pick them up at start. Replace `EndedPlaceholder` in `SessionPage.tsx` with the result states. The session screen already switches on `session:status`.
- T14: `SessionClock` handles only the session deadline. Add the phase timer next to it (`track` takes one deadline now). The phase clock in the header already counts to the active phase `endsAt`; make it orange in state 2.3. `useSessionTime` reads the `ACTIVE` phase.
- T06, T08, T15: add new server events to the `SessionEvent` union. Own timers should use the injected `Timers`; e2e tests advance `FakeClock`, which runs the due timers. In e2e tests, wait for the agent message (`role: 'AGENT'`), not the first `message:new`, before an app closes. Otherwise a running turn logs "Cannot use a pool after calling end on the pool".
- `HarnessService.interrupt(sessionId, task)` runs work that must replace the running turn.
