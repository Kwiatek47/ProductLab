---
id: T15
title: Voice conversation
type: AFK
status: in-progress
iteration: 2
wave: 2
group: W2-B
blocked_by: [T05]
specs: ["006"]
stories: ["006/US1", "006/US2", "006/US3"]
integration: ""
---

# T15: Voice conversation

## Goal

The user holds "Mów" to answer by voice, the words appear as their message, and the agent's answers play aloud. No recording is stored.

## Scope

- Spec requirements: `006/R1` to `006/R8`.
- api: `SpeechToText` and `TextToSpeech` interfaces, ElevenLabs implementations and fakes, `voice:send`, `voice:output`, `agent:audio`, `VOICE_FAILED`, blocking own-initiative turns while recording, the speaker switch value in the live session state.
- web: "Mów" button with mouse, touch and keyboard (state 2.2), recording limit 60 s, playback, "Agent mówi" indicator, voice label on messages, microphone permission handling, speaker switch in the conversation header.

## Out of scope

- Open microphone and interruptions (iteration 3).

## Acceptance criteria

- [ ] `006/A1`: Fake speech to text gives a user message with source `VOICE` and starts a turn.
- [ ] `006/A2`: Each agent message is followed by `agent:audio`.
- [ ] `006/A3`: `voice:send` while the agent thinks gives `INVALID_STATE`.
- [ ] `006/A4`: No audio in files, database or logs after a voice turn.
- [ ] `006/A5`: Empty transcription gives `VOICE_FAILED`.
- [ ] `006/A6`: Audio over 60 s gives `VALIDATION_FAILED`.
- [ ] `006/A7`: Manual with real keys: full voice exchange in Polish, button locks.
- [ ] `006/A8`: Manual with real keys: under 8 s from end of recording to agent audio in 8 of 10 tries.
- [ ] `006/A9`: Speaker switch off gives no `agent:audio` and no text to speech call; it stays off after `session:join`; a new session starts with the voice on.

## Test boundaries

- Gateway through `socket.io-client` with fake voice clients.
- Only the manual criteria use real ElevenLabs keys from T02. The author decided on 2026-11-24 that T15 does not wait for T02: code reads model names and keys from environment variables, tests use fakes, and the manual criteria stay open until T02 is done.

## Files and hotspots

- New `apps/api/src/voice`, `apps/api/src/realtime`, conversation panel in `apps/web`.

## Handoff

Filled by `/handoff` when the ticket is implemented.
