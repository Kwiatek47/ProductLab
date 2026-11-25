---
id: T24
title: Trial of 10 sessions with real AI
type: HITL
status: todo
iteration: 2
wave: 4
group: W4-B
blocked_by: [T02, T12, T14]
specs: ["005", "007"]
stories: []
integration: "I2 Real AI quality"
---

# T24: Trial of 10 sessions with real AI

Deferred on 2026-11-24: the author deferred the model choice (T02). This ticket waits for T02 and does not block T25. Without it, integration point I2 stays open.

## Goal

The interviewer and the evaluator work well with the chosen models before the final verification. architecture.md, "Risks", asks for about 10 scripted sessions.

## Scope

- 10 sessions with real keys: each mode, each level at least once, 3 in English. The author plays the candidate, or approves a script that Claude runs.
- Measure: first agent reply time (NFR2, p95 under 5 s), AI cost per session (NFR17, under 0.10 USD), schema failures and fallbacks (NFR6), requirements released as planned, evaluation scores that the author finds fair.
- Tune prompts and the plan hints. Prompt changes are code changes with tests.

## Out of scope

- Voice latency (checked in T15).

## Acceptance criteria

- [ ] H1: A table of the 10 sessions with time to first reply, cost, failures and the author's fairness note, saved in the Handoff section.
- [ ] H2: NFR2 and NFR17 are met, or the author accepts the measured values and `docs/requirements.md` is updated.
- [ ] H3: The author confirms that the interviewer does not sound scripted in at least 8 of 10 sessions.
- [ ] `006/A7` (moved from T15 on 2026-11-24): Manual with real ElevenLabs keys: full voice exchange in Polish, button locks.
- [ ] `006/A8` (moved from T15 on 2026-11-24): Manual with real ElevenLabs keys: under 8 s from end of recording to agent audio in 8 of 10 tries.

## Test boundaries

- Real OpenAI calls only here, never in automated tests.

## Files and hotspots

- Prompt texts in `apps/api/src/harness` and `apps/api/src/evaluation`.

## Integration point I2: Real AI quality

Full multi-phase sessions with real models. Voice is checked in T15.

## Handoff

Filled by `/handoff` when the ticket is done.
