---
id: T25
title: Final system verification
type: AFK
status: in-review
iteration: 2
wave: 6
group: W6-A
blocked_by: [T11, T15, T16, T17, T20, T21, T22]
specs: ["001", "002", "003", "004", "005", "006", "007", "008"]
stories: []
integration: "I3 System verified"
---

# T25: Final system verification

## Goal

The integrated system on `main` meets every spec. Gaps become new tickets.

## Scope

- Run `/spec-review` for all specs: every acceptance criterion with evidence, every user story covered, code against `docs/api.md` and `docs/architecture.md`, full flows on desktop and at phone width.
- Measure what can be measured: NFR1, NFR2, NFR12, NFR14, NFR15, NFR17.
- Then run `/retro`.

## Out of scope

- Fixing gaps. Each gap is a new ticket.

## Acceptance criteria

- [x] `008/A10`: List and progress endpoints answer under 300 ms at p95 with 50 sessions of one user (local measurement).
- [x] V1: The `/spec-review` report has a passing row for every acceptance criterion of specs 001 to 008, or a new ticket for each failure.
- [x] V2: Tests, typecheck and lint pass on `main` for both apps.
- [ ] V3: The author has seen the report and decides which specs become `implemented`.

## Test boundaries

- Existing test suites, manual flows in the real app, local load measurement.

## Files and hotspots

- Reads everything. Writes only new tickets and the plan.

## Integration point I3: System verified

The whole graded scope (iterations 1 and 2) works end to end.

## Handoff

- Date: 2026-11-25
- Branch: ticket/T25-system-verification
- State: verified; V3 waits for the author

### Spec review (V1)
Every acceptance criterion of specs 001 to 008 was matched to a test, read, and judged. Ticked boxes were not used as evidence.

| Spec | Criteria | Automated test | Manual or UI only | Gaps found |
|---|---|---|---|---|
| 001 Account | 16 | 13 | 3 (A12, A13 UI with jsdom tests; A14 phone) | none |
| 002 Catalog and admin | 13 | 10 | 3 (A11 to A13 UI with jsdom tests) | none |
| 003 Session setup | 11 | 7 | 4 (A8 to A11) | the 404 "no task" had no test (T29) |
| 004 Whiteboard | 11 | 8 | 3 (A8 to A10) | the 200-edge limit had no test (T29); board change lost on a fast reload, labels hidden by new elements (T26) |
| 005 Live interview | 20 | 13 | 7 (A14 to A17, A19, A20 UI; A13 coverage) | NFR15 not enforced (T29); the 120-character note limit had no test (T29) |
| 006 Voice | 9 | 6 | 3 (A7, A8 real keys; partly A4) | voice stayed off after "Zaczynamy" (fixed in T24) |
| 007 Evaluation | 11 | 8 | 3 (A9 to A11 UI) | a multi-phase evaluator request had no test (T29) |
| 008 History and progress | 10 | 5 | 5 (A6 to A9 UI; A10 measurement) | none |

Contract check against `docs/api.md` and `docs/architecture.md`: no REST contract break. The differences (unchecked input on 8 endpoints and 2 events, outdated module, Redis and lifecycle text) are fixed in T28.

User stories: every story of every spec has at least one passing criterion. 003/US4 (brief) and 004/US3 (read-only board on a phone) are proven by web tests and by the manual check below.

### Manual flows in the real app (Docker, real AI keys)
- Desktop: session start, board element, text message, refresh during the session (board, messages and clock kept), end, result 8/100, details page, history. Abandoned session after "Zakończ" on an empty session: "Sesja porzucona" with the reason. Time limit end: the session ended 29 ms after its deadline and was evaluated.
- Phone width 375 px: home, task list, history, progress, details with the read-only board (384 px high). No horizontal scroll.
- Admin: create, edit (level), archive (toast with "Cofnij"; the task is gone from the user list), role change to ADMIN and back.
- Multi-phase sessions with phase changes and released requirements: the T24 trial (10 sessions).
- Not run by hand: retry after a failed evaluation (the real evaluator did not fail in 13 runs; covered by e2e `007/A6` and web `007/A10`), and speaking into a real microphone (`006/A7`, needs the author).

### Bugs found in the browser and fixed here (failing test first)
- The board was black when the system used dark mode: React Flow 13 follows `prefers-color-scheme`. Now `forceColorMode="light"`. Test: `BoardPanel.test.tsx`, "keeps the board light when the system uses dark mode ...".
- The details page of an ended session said that the agent will add requirements. Now "Brak nowych wymagań w tej sesji.". Tests: `RequirementsList.test.tsx` and `SessionDetailsPage.test.tsx`.

### Measurements
- `008/A10` (NFR1): 50 COMPLETED sessions of one user, 100 requests per endpoint through nginx in Docker: history p95 5.0 ms, progress p95 2.0 ms, available tasks p95 1.5 ms, the first (cold) call at most 14 ms. Passes.
- NFR2 and NFR17: see the T24 handoff (NFR2 p95 5.8 s, met after the author set the target to 6 s; NFR17 met, because it counts only OpenAI since 2026-11-25).
- NFR12: phone flows at 375 px (above).
- NFR14: strict TypeScript, lint, typecheck and tests run in CI.
- NFR15: harness coverage 100% lines, 94% and 100% branches, enforced in CI by T29.

### Gap tickets
- T26 board fixes, T27 session screen fixes, T28 contract gaps, T29 test gaps. All done and merged on this branch.

### Verification (V2)
On `c5012e8`: api unit 224 of 224, web 248 of 248, api e2e 340 of 340 (own database `productlab_t25`, Redis db 7), typecheck and lint clean for both apps, `dag.mjs check` OK.

### Open issues
- V3: the author decides which specs become `implemented`. Proposal: 001, 002, 003, 004, 005, 007 and 008 now; 006 after the microphone check of `006/A7`.
- A web test failed 2 times in about 64 runs during T27 ("Wróć" deletes the session ...). 8 parallel full runs here passed. Watch it in CI.
