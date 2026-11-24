---
id: T08
title: Planned requirements and live notes
type: AFK
status: in-review
iteration: 1
wave: 2
group: W2-B
blocked_by: [T05]
specs: ["003", "005"]
stories: ["005/US3", "005/US4"]
integration: ""
---

# T08: Planned requirements and live notes

## Goal

During the session the agent releases 1 or 2 planned requirements into the list next to the board, and shows short live notes in their panel.

## Scope

- Spec requirements: `003/R4`, `005/R6` (full plan: covered topics, release rule, one hint per turn), `005/R11`, `005/R12`.
- Prisma: `Observation` model and migration.
- api: choice of planned requirements at session creation, release rule in the interview plan, `requirement:new`, notes in the interviewer schema, `observation:new`, no notes when live notes are off.
- web: "Nowe wymagania" list with phase and time, and the "Notatki na żywo" panel (collapsible), as in state 2.1.

## Out of scope

- The live notes switch in the form (T20).

## Acceptance criteria

- [x] `003/A4`: A new session has 1 or 2 unreleased requirements from the task.
- [x] `005/A8`: With fixed random and fake clock, 2 requirements release after 1/3 and 2/3 of the session time.
- [x] `005/A9`: Notes are stored and emitted when on; none are emitted when off.
- [x] `005/A19`: Manual: in state 2.1 requirements and notes appear in their lists.

## Test boundaries

- Interview plan: pure unit tests with fake clock and fixed random source.
- Events through `socket.io-client` with the fake `LlmClient`.

## Files and hotspots

- `apps/api/src/harness` (plan, interviewer schema), `apps/api/src/sessions` (create), side panels of the session screen.
- Shares files with T06 and T07. Merge after T07.

## Handoff

- Date: 2026-11-24
- Branch: ticket/T08-requirements-notes
- State: done and verified. Work stopped once on an API spend limit and continued from the same commits.

### Behaviour
- A new session gets 1 or 2 of the task's planned requirements as `Requirement` rows without a phase or a release time. The first random draw decides the count (below 0.5 gives 1). The next draws pick different texts (`003/R4`, `003/R8`).
- The interview plan releases requirement k of n at the first agent turn after k/(n+1) of the session time (from `startedAt` to `deadlineAt`). It waits until the user sent at least 2 messages. It releases at most one per turn (`005/R11`). The hint of that turn asks the interviewer to give the requirement, to say that it is in the list next to the board, and to ask how it changes the solution.
- The release is stored with the phase and the time, and `requirement:new` is emitted before the agent message. A dropped turn or a fallback answer does not release. The next turn does.
- Released requirements are listed in the interviewer context, one per line. Unreleased ones never are.
- The plan keeps the expected topics that the interviewer reports in `coveredTopics`. Only exact task topics count; letter case and spaces are ignored. When no requirement is due, the hint names the topics not covered yet. A task without expected topics gets no topic line (`005/R6`).
- With live notes on, each note whose criterion belongs to the current phase is stored as an `Observation`, then emitted as `observation:new`, after the agent message. Notes with another criterion are dropped. With live notes off, nothing is stored or emitted, and the context asks for no notes (`005/R12`, `005/R19`).
- `session:join` returns the released `requirements` and the `observations`, oldest first.
- web: "Nowe wymagania" under the board shows each requirement with the phase name and the time since the session start, for example "Projekt systemu · 05:07 od startu". "Notatki na żywo" above the conversation shows the criterion name, a plus or minus mark and the text, newest first. Its header button folds it and then shows the count. It is hidden when the session has live notes off. Both lists keep items that arrive before a `session:join` or `session:start` acknowledgement.

### Changed modules
- `apps/api/prisma/schema.prisma`, migration `20261124190000_add_observation` (renamed in the merge so it sorts after `add_task_seed_key`): model `Observation` (id, seq, sessionPhaseId, criterionKey, sentiment, text, createdAt) and enum `Sentiment`. It deletes in cascade from `SessionPhase`. `Requirement` is unchanged.
- `apps/api/src/catalog/planned-requirements.ts`: `choosePlannedRequirements`. `CatalogService.plannedRequirementsFor(task)` uses the injected `Random`.
- `apps/api/src/sessions/sessions.service.ts`: requirement rows in `create`. `getState` fills `requirements` and `observations`. `loadTurn` adds `startedAt`, `requirements` and `coveredTopics`. New methods `releaseRequirement`, `saveObservations` and `addCoveredTopics`. Both writes refuse a phase of another session.
- `apps/api/src/sessions/requirement-views.ts` (new): `RequirementView`, `ObservationView` and their mappers.
- `apps/api/src/sessions/covered-topics.store.ts` (new): `CoveredTopicsStore`, a Redis set `live-session-topics:<id>` that expires after 2 days. Registered in `SessionsModule`.
- `apps/api/src/harness/requirement-release.ts` (new): `dueRequirement`. `apps/api/src/harness/covered-topics.ts` (new): `coveredExpectedTopics`, `uncoveredTopics`.
- `apps/api/src/harness/interview-plan.ts`: optional `newRequirement` and `uncoveredTopics` in `PlanInput`.
- `apps/api/src/harness/harness.service.ts`: release, notes and topics after the interviewer answer. `context-builder.ts`: released requirements. `interview-sessions.ts`: new port methods and `TurnData` fields.
- `apps/api/src/events/event-bus.ts`: `requirement:new` and `observation:new`. `apps/api/src/llm/fake-llm.client.ts`: `interviewerReply(say, extra)`.
- `apps/web/src/session/RequirementsList.tsx` and `LiveNotesPanel.tsx` (new). `apps/web/src/pages/SessionPage.tsx`: layout of state 2.1, event handlers, generic `withItem` and `mergeItems`. `apps/web/src/api.ts`: `RequirementView`, `ObservationView`.
- Docs: `docs/api.md` (payloads of `requirement:new` and `observation:new`, state lists, requirements at create). `docs/architecture.md` (status, covered topics in Redis).

### Tests
- `003/A4`: `apps/api/test/sessions.e2e-spec.ts` "with random 0 stores 1 unreleased requirements taken from the task (003/A4)" and "with random 0.9 stores 2 ...". Unit: `apps/api/src/catalog/planned-requirements.spec.ts`.
- `005/A8`: `apps/api/test/requirements-notes.e2e-spec.ts` "releases 2 requirements after 1/3 and 2/3 of the session time, each with requirement:new, phase and time". It uses `FixedRandom(0.9)`, `FakeClock` and socket.io-client, and checks that 1 ms before each threshold nothing is released. Unit: `apps/api/src/harness/requirement-release.spec.ts` (thresholds, 1 of 1 at half time, one per turn, 2 user messages) and `harness.service.spec.ts` "planned requirements (spec 005/R11)" (event order, fallback and dropped turn keep the requirement, context lines).
- `005/A9`: `requirements-notes.e2e-spec.ts` "stores the notes and emits observation:new when live notes are on" and "emits and stores no notes when live notes are off". Unit: `harness.service.spec.ts` "live notes (spec 005/R12)".
- `005/R6`: `requirements-notes.e2e-spec.ts` "keeps the expected topics the interviewer reported, so later hints name only the others". Unit: `covered-topics.spec.ts`, `interview-plan.spec.ts`, and `harness.service.spec.ts` "names no topics in the hint when the task has no expected topics".
- Phase ownership: `requirements-notes.e2e-spec.ts` "refuses a phase of another session for notes and requirements".
- `005/A19` support in web: `apps/web/src/session/RequirementsList.test.tsx`, `apps/web/src/session/LiveNotesPanel.test.tsx`, `apps/web/src/pages/SessionPage.test.tsx` (events reach both panels, merge on a new join, a first-turn note before the start acknowledgement, panel hidden when notes are off).

### Verification
- `pnpm --filter api test`: 73 of 73 passed (13 suites).
- `pnpm --filter api test:e2e` with `DATABASE_URL=.../productlab_t08` and `REDIS_URL=redis://localhost:6379/8`: 78 of 78 passed (8 suites).
- `pnpm --filter api typecheck`: exit 0. `pnpm --filter api lint`: exit 0. `pnpm --filter api prisma:check`: "No difference detected."
- `pnpm --filter web test`: 40 of 40 passed (6 files). `pnpm --filter web typecheck`: exit 0. `pnpm --filter web lint`: exit 0. `pnpm --filter web build`: exit 0.
- After the merge with T06, T07, T09, T10, T17 and T19: api unit 121 of 121 (18 suites). api e2e 193 of 193 (17 suites) in 3 runs in a row. api typecheck and lint exit 0. `prisma:check` "No difference detected." on `productlab_t08` and on a fresh database. web 131 of 131 (14 files). web typecheck, lint and build exit 0. The manual check ran again on the merged screen with the same result, now with the React Flow board and the clocks.
- Harness coverage (jest `--coverage` on `src/harness`): 92.2% of statements, 94.4% of lines. `interview-plan.ts`, `requirement-release.ts`, `covered-topics.ts` and `context-builder.ts`: 100%.
- Mutation checks: storing notes with live notes off, not saving covered topics, and never releasing each made the matching e2e test fail.
- Manual `005/A19`. Playwright against the built api on port 3008 with a scripted fake `LlmClient` that returns notes, and Vite on port 5108. No Docker. After "Zaczynamy" both lists showed their empty text (state 1.2). After 2 user messages I moved `Session.startedAt` 20 minutes back in PostgreSQL to pass the threshold. The next answer released a requirement. It appeared in "Nowe wymagania" with "Projekt systemu" and a time, and the agent message named it. Notes appeared in "Notatki na żywo" with the criterion names and the marks, newest first. Folding showed "Notatki na żywo(6)". After a reload both lists were unchanged. At 360 px there was no horizontal scroll. Before the reload the time showed "00:00", because I changed `startedAt` only in the database. After the reload it showed "20:00". I ran the check again after the review fixes and saw the same result.
- The UI prototype on claude.ai was not reachable. The panels follow the spec text for state 2.1, not the artboard. The author should compare them.
- `/code-review` (medium) found 1 important issue and 5 nits. Fixed: first-turn notes lost when the start acknowledgement arrived, panel shown with notes off, requirements joined on one line, topic hint for a task without topics, no phase ownership check. One nit is not fixed; see Open issues.

### Open issues
- The release order of the chosen requirements is by row id, not by draw order. Any order fits the spec, so I added no column.
- The time in "Nowe wymagania" is the time since the session start ("05:07 od startu"). The spec says "phase and time" without a format. The author should confirm it.
- "Notatki na żywo" shows the newest note first, so a new note is visible without scrolling. The spec does not say. The author should confirm it.
- If the interviewer fails twice (fallback), the requirement waits for the next good turn. With a broken model a requirement may never release.
- The 2-message minimum in `005/R11` is marked "proposed" in the spec. It is `MIN_USER_MESSAGES_FOR_RELEASE` in `apps/api/src/harness/requirement-release.ts`.
- No real OpenAI call was made (T02 is deferred). Whether a real model copies the expected topics exactly into `coveredTopics` is not tested. T24 should check it.

### For the next agents
- Merged on 2026-11-24 with T06, T07, T09, T10, T17 and T19 (commits `1b67998`, `358600b`). In the merge: a turn that releases a requirement must speak, also on a board change, and its hint allows no empty "say". Notes and topics of a silent own turn still count. `forgetLiveStates` (session end and account delete) deletes `live-session-topics:<id>`, and `addCoveredTopics` deletes it again when the session stopped during the turn. The account delete test counts `Observation` rows and checks the topics key. T15 will meet the same files: `harness.service.ts` (`takeTurn`) and `SessionPage.tsx` (layout and `keepShownItems`). `toSessionState` still returns empty lists; `getState` replaces them.
- New model: `Observation`, with the enum `Sentiment`. It cascades from `SessionPhase`, so it goes with `Session` and `User`. `rowsLeft()` in `apps/api/test/account.e2e-spec.ts` counts it.
- T14: `dueRequirement` uses the whole session time, not the phase time. A release is stored with the current phase. `PhaseDefinition.criteria` decides which notes are kept, so the new phases need their criterion keys. `TurnData.requirements` holds all requirements of the session across phases.
- T20: the notes panel is already hidden when `state.liveNotes` is false (`SessionPage.tsx`), and the context already asks for no notes when they are off. T20 needs the form controls and the English check.
- T12 (evaluation): released requirements are `Requirement` rows with `releasedAt`. The evaluator must not read `Observation` rows (decision log, 2026-11-24).
- Test helpers: `interviewerReply(say, { notes, coveredTopics })` in `apps/api/src/llm/fake-llm.client.ts`. `FixedRandom(0.9)` gives 2 requirements, `FixedRandom(0)` gives 1.
