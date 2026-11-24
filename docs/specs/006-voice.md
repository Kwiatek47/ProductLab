# 006: Voice conversation

- Status: `approved`
- Date: 2026-11-24
- Features from [product.md](../product.md): F6 (voice part)
- Requirements from [requirements.md](../requirements.md): FR7, NFR3, NFR10

## Goal

The user can answer by voice like in a real interview, and hear the agent, without the app storing any recording.

## Scope

Push-to-talk recording, speech to text, agent text to speech, playback, locking rules.

## Out of scope

- Open microphone and interrupting the agent (iteration 3).

## User stories

1. US1: As a user I want to hold a "Mów" button, speak, and have my words appear as my message.
2. US2: As a user I want to hear the agent's answers.
3. US3: As a user I want to know that my recordings are not stored.

## Functional requirements

- R1: The user holds "Mów" (mouse, touch, or Space or Enter while it has focus) to record. Releasing it sends `voice:send` with the audio and its mime type. A recording is at most 60 seconds; at 60 seconds it stops and sends.
- R2: The gateway converts the audio to text through `SpeechToText`. From then on it is a user message with source `VOICE` (spec 005, R3).
- R3: When the agent voice is on (R8), the agent's answer text is converted to audio through `TextToSpeech` and sent as `agent:audio` after its `message:new`. The web app plays it.
- R4: "Mów" is disabled while the agent thinks or speaks. The user cannot interrupt the agent.
- R5: While the user records, the agent does not start an own-initiative turn (spec 005, R7).
- R6: Recordings are never stored or logged, on the server or in the browser storage. Only the text is stored.
- R7: If speech to text fails or returns empty text, the user gets the error `VOICE_FAILED` and can try again or type. If text to speech fails, the text answer stays and no audio plays.
- R8: A speaker switch in the conversation header turns the agent voice on or off. It is on when the session starts. The web app sends `voice:output` with `enabled`. The server keeps the value in the live session state, so it survives a refresh. When it is off, the server makes no audio (decided 2026-11-24).

## User interface

- Artboard "2.2 Odpowiedź głosem": "Mów" pressed shows recording state with a pulse. A message from voice has the label "z nagrania głosowego".
- "Agent mówi" indicator while audio plays.
- Speaker switch in the conversation header, with an `aria-label` that says whether the agent voice is on or off. The UI design has no artboard for it; use the style of the header buttons.
- Text under the button: "Nie przerwiesz agenta, gdy mówi. Nagrań nie zapisujemy, tylko tekst."
- The browser asks for microphone permission on the first press. If it is refused, the button explains how to allow it and the text input stays.

## Contracts

### WebSocket events

`voice:send`, `voice:output`, `agent:audio`, `message:new` with `source: VOICE`, error `VOICE_FAILED`. See [api.md](../api.md).

### External calls (OpenAI, ElevenLabs)

ElevenLabs speech to text and text to speech, only in `apps/api`, behind `SpeechToText` and `TextToSpeech`. Models: open decision (architecture.md).

## Edge cases and errors

- Audio longer than 60 seconds or an unknown mime type: `VALIDATION_FAILED`.
- `voice:send` while the agent thinks: `INVALID_STATE`.
- Microphone permission refused: no event is sent.

## Acceptance criteria

- [ ] A1 (R2): With a fake `SpeechToText`, `voice:send` creates a user `message:new` with source `VOICE` and the fake text, and starts an agent turn.
- [ ] A2 (R3): With a fake `TextToSpeech`, each agent message is followed by `agent:audio` with its message id.
- [ ] A3 (R4): `voice:send` while the agent thinks gives `INVALID_STATE`.
- [ ] A4 (R6): No file, database row or log line contains audio after a voice turn (test checks the database and the captured logs).
- [ ] A5 (R7): An empty transcription gives `VOICE_FAILED` and no message.
- [ ] A6 (R1): Audio over 60 seconds gives `VALIDATION_FAILED`.
- [ ] A7 (UI): Manual with real keys: hold "Mów", speak a Polish sentence, release; the text appears with the voice label, the agent answers and the answer plays; "Mów" is disabled during thinking and playback.
- [ ] A8 (NFR3): Manual with real keys: from the end of recording to the start of the agent's audio takes under 8 seconds in 8 of 10 tries.
- [ ] A9 (R8): After `voice:output` with `enabled: false`, agent messages come without `agent:audio` and the fake `TextToSpeech` is not called. After a new `session:join`, the switch is still off. A new session starts with the voice on.

## Open questions

- None.
