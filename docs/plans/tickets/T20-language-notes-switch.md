---
id: T20
title: Conversation language and live notes switch
type: AFK
status: in-progress
iteration: 2
wave: 3
group: W3-A
blocked_by: [T08, T09]
specs: ["003", "005"]
stories: ["003/US3", "005/US4"]
integration: ""
---

# T20: Conversation language and live notes switch

## Goal

The user chooses Polish or English for the conversation and turns the live notes panel on or off when starting a session.

## Scope

- Spec requirements: UI parts of `003/R6` and `005/R12`; the language reaches the interviewer and the fallback sentence (`005/R8`, `005/R9`).
- web: language choice and live notes switch in the task dialog and in quick start; the session screen hides the notes panel when notes are off.
- api: check that English sessions get English prompts and the English fallback sentence.

## Out of scope

- User interface language: it stays Polish.

## Acceptance criteria

- [ ] `003/A10`: Manual: both controls are visible in both forms and reach the created session.
- [ ] `005/A17`: Manual: notes panel hidden when notes are off; the conversation follows the chosen language.

## Test boundaries

- Context builder unit test for English; forms through Vitest.

## Files and hotspots

- Home forms and session screen side panel in `apps/web`, prompt texts in `apps/api/src/harness`.

## Handoff

Filled by `/handoff` when the ticket is implemented.
