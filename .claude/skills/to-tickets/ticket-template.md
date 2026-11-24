---
id: TNN
title: Short name of the behaviour
type: AFK
status: todo
iteration: 1
wave: 2
group: W2-A
blocked_by: []
specs: []
stories: []
integration: ""
---

# TNN: Short name of the behaviour

<!-- Header fields
type: AFK (an agent can finish it alone) or HITL (a human must act).
status: todo, in-progress, in-review, done. Ready, Blocked and HITL are computed by dag.mjs.
blocked_by: ticket ids whose result this ticket needs. Leave blocks out: dag.mjs computes it.
specs: spec numbers as strings, for example ["001", "005"]. The ticket stays blocked until each is approved.
stories: user stories, for example ["005/US1"].
integration: empty, or the integration point this ticket closes, for example "I1 MVP end to end".
Delete this comment in a real ticket. -->

## Goal

One or two sentences: the observable behaviour a user or a test sees when this ticket is done.

## Scope

- Spec requirements: `NNN/R1`, `NNN/R2`.
- Layers: Prisma, api module, REST or WebSocket entry, web screen, tests. Name only the ones this ticket needs.
- UI design: artboard names, if any.

## Out of scope

- What a later ticket adds. Name that ticket.

## Acceptance criteria

Copied from the spec, with the spec ids. Each is checkable by a test or a concrete manual step.

- [ ] `NNN/A1`:
- [ ] `NNN/A2`:

## Test boundaries

- Public interfaces to test through: endpoints, events, exported functions, screens.
- What is faked: OpenAI, ElevenLabs, the clock. Never call real AI APIs in tests.
- Integration tests with real PostgreSQL and Redis, if needed.

## Files and hotspots

- Main folders this ticket changes.
- Shared files that other tickets in the same wave also change.

## Handoff

Filled by `/handoff` when the ticket is implemented.
