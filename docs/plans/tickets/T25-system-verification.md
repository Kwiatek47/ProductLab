---
id: T25
title: Final system verification
type: AFK
status: todo
iteration: 2
wave: 6
group: W6-A
blocked_by: [T11, T15, T16, T17, T20, T21, T22, T23, T24]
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

- [ ] `008/A10`: List and progress endpoints answer under 300 ms at p95 with 50 sessions of one user (local measurement).
- [ ] V1: The `/spec-review` report has a passing row for every acceptance criterion of specs 001 to 008, or a new ticket for each failure.
- [ ] V2: Tests, typecheck and lint pass on `main` for both apps.
- [ ] V3: The author has seen the report and decides which specs become `implemented`.

## Test boundaries

- Existing test suites, manual flows in the real app, local load measurement.

## Files and hotspots

- Reads everything. Writes only new tickets and the plan.

## Integration point I3: System verified

The whole graded scope (iterations 1 and 2) works end to end.

## Handoff

Filled by `/handoff` when the ticket is done.
