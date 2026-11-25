---
id: T02
title: Choose AI models and set API keys
type: HITL
status: todo
iteration: 1
wave: 0
group: W0-B
blocked_by: []
specs: []
stories: []
integration: ""
---

# T02: Choose AI models and set API keys

Deferred on 2026-11-24 by the author. Code reads model names and keys from environment variables, and tests use fakes. T15 does not wait for this ticket. T24 does.

## Goal

The OpenAI and ElevenLabs models are chosen and recorded, and the author has working keys in the local `.env`. This closes the first item of "Open technical decisions" in `docs/architecture.md`.

## Scope

The author decides:

1. The OpenAI model for the interviewer (one call per turn, needs low latency, NFR2: first reply under 5 s).
2. The OpenAI model for the evaluator (one call per session, needs a good rubric judgement).
3. The ElevenLabs speech to text model, and the text to speech model with one Polish and one English voice.

Inputs for the decision: NFR2, NFR3 (voice under 8 s), NFR17 (AI cost under 0.10 USD per session). Claude can prepare a comparison of models, prices and latency on request.

## Out of scope

- Code. Tests always use fakes. Model names are read from environment variables.

## Acceptance criteria

- [ ] H1: `docs/architecture.md` records the 4 choices in the decision log and no longer lists the models as open.
- [ ] H2: `.env.example` lists `OPENAI_API_KEY`, `OPENAI_INTERVIEWER_MODEL`, `OPENAI_EVALUATOR_MODEL`, `ELEVENLABS_API_KEY`, `ELEVENLABS_STT_MODEL`, `ELEVENLABS_TTS_MODEL`, `ELEVENLABS_VOICE_PL`, `ELEVENLABS_VOICE_EN` without values.
- [ ] H3: The author confirms that the local `.env` has working keys. Keys are never committed or pasted into the chat.

## Test boundaries

- None. This ticket is a decision.

## Files and hotspots

- `docs/architecture.md`, `.env.example`.

## Handoff

Filled by `/handoff` when the ticket is done.
