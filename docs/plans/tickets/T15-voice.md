---
id: T15
title: Voice conversation
type: AFK
status: in-review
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

- [x] `006/A1`: Fake speech to text gives a user message with source `VOICE` and starts a turn.
- [x] `006/A2`: Each agent message is followed by `agent:audio`.
- [x] `006/A3`: `voice:send` while the agent thinks gives `INVALID_STATE`.
- [x] `006/A4`: No audio in files, database or logs after a voice turn.
- [x] `006/A5`: Empty transcription gives `VOICE_FAILED`.
- [x] `006/A6`: Audio over 60 s gives `VALIDATION_FAILED`.
- [ ] `006/A7`: Manual with real keys: full voice exchange in Polish, button locks.
- [ ] `006/A8`: Manual with real keys: under 8 s from end of recording to agent audio in 8 of 10 tries.
- [x] `006/A9`: Speaker switch off gives no `agent:audio` and no text to speech call; it stays off after `session:join`; a new session starts with the voice on.

## Test boundaries

- Gateway through `socket.io-client` with fake voice clients.
- Only the manual criteria use real ElevenLabs keys from T02. The author decided on 2026-11-24 that T15 does not wait for T02: code reads model names and keys from environment variables, tests use fakes, and the manual criteria stay open until T02 is done.

## Files and hotspots

- New `apps/api/src/voice`, `apps/api/src/realtime`, conversation panel in `apps/web`.

## Handoff

- Date: 2026-11-24
- Branch: ticket/T15-voice
- State: done and verified, except the manual criteria A7 and A8, which need real ElevenLabs keys (T02).

### Behaviour
- The user holds "Mów" with the mouse, a finger, or Space or Enter while it has focus. Releasing sends `voice:send` with the audio, its mime type and its length. At 60 seconds the recording stops and is sent (`006/R1`).
- The server turns the audio into text with `SpeechToText` and stores a user message with source `VOICE`. It emits `message:new` and the agent takes a turn (`006/R2`). The web shows the label "z nagrania głosowego" under such a message.
- After each agent `message:new`, the gateway makes the audio with `TextToSpeech` and sends `agent:audio` (`messageId`, `audio`, `mimeType`). The web plays the audio in order and shows "Agent mówi" (`006/R3`).
- "Mów" is disabled while the agent thinks or its audio plays. `voice:send` while the agent thinks gives `INVALID_STATE` (`006/R4`). One exception: a recording that the connection announced with `voice:recording` before the agent began to think is accepted, so a long answer is not lost.
- `voice:recording` marks the user as recording. While recording, the harness starts no own-initiative turn and drops an own-initiative answer that comes back during a recording. The gateway makes no agent audio and the web plays none (`006/R5`). `voice:send`, `voice:recording` with `false`, a closed connection, or 65 seconds end the flag.
- The audio is never stored or logged on the server or in browser storage. Only the text is stored (`006/R6`).
- Speech to text that fails or returns empty text gives `VOICE_FAILED` and no message. Text to speech that fails leaves the text and sends no audio (`006/R7`).
- The speaker switch in the conversation header sends `voice:output`. The value is stored in Redis (`live-session:<id>:voice-output`) and comes back in the `session:join` state as `voiceOutput`. A new session starts with the voice on. When it is off the server makes no audio (`006/R8`). The switch has `aria-label` "Głos agenta włączony" or "Głos agenta wyłączony".
- Microphone permission refused: the web explains how to allow it and sends no event. The text input stays.
- Without `ELEVENLABS_API_KEY`: the api starts and logs a warning. The full state has `voiceAvailable: false`. "Mów" and the speaker switch are disabled, with the gray note "Odpowiedź głosem jest niedostępna na tym serwerze. Napisz odpowiedź.". `voice:send` gives `VOICE_FAILED` with message `Voice is not configured on the server`. No agent audio is made. The conversation works by text.

### Changed modules
- `apps/api/src/voice` (new): `SpeechToText` and `TextToSpeech` interfaces, offline clients, `ElevenLabsSpeechToText` and `ElevenLabsTextToSpeech` (plain `fetch`, 15 s timeout, MP3 output), `FakeSpeechToText` and `FakeTextToSpeech`, `VoiceModule` with `createVoiceClients(env)`.
- `apps/api/src/realtime/realtime.gateway.ts`: handlers `voice:send`, `voice:output`, `voice:recording`, `handleDisconnect`, agent audio after agent `message:new` (chained per session), voice fields in the `session:join` and `session:start` acknowledgements, `maxHttpBufferSize` for 2 MB of audio (also as base64 over polling).
- `apps/api/src/realtime/realtime.dto.ts`: `validateRecording`, `VoiceSendDto`, `VoiceOutputDto`, `VoiceRecordingDto`, `MAX_AUDIO_BYTES` (2,000,000), `MAX_RECORDING_MILLISECONDS` (60,000). `ws-error.ts`: code `VOICE_FAILED`.
- `apps/api/src/harness`: `HarnessService.setRecording`, `isRecording`, and the recording check before and after the interviewer call of an own-initiative turn. `interview-plan.ts`: `isOwnInitiative(trigger)`.
- `apps/api/src/sessions`: `addUserMessage(..., source)`, `languageOfRunning`, `agentVoice`, `setVoiceOutput`. `SessionStateStore`: `getVoiceOutput`, `saveVoiceOutput` (own key; `delete` removes it too).
- `apps/api/src/app.module.ts`: imports `VoiceModule`.
- `apps/web/src/voice` (new): `recorder.ts` (`MediaRecorder`, Opus at 32 kbit/s, memory only), `player.ts` (`Audio` from a blob URL), `agent-voice.ts` (play queue), `TalkButton.tsx`, `SpeakerSwitch.tsx`.
- `apps/web/src/pages/SessionPage.tsx`: `agent:audio` subscription, voice controls passed to the conversation panel, header with the speaker switch, voice label, "Agent mówi". `api.ts`: `voiceOutput`, `voiceAvailable`, `AgentAudio`.
- `apps/web/nginx.conf`: `client_max_body_size 4m` for `/socket.io/` (polling fallback).
- `.env.example`, `docker-compose.yml`: `ELEVENLABS_API_KEY`, `ELEVENLABS_STT_MODEL`, `ELEVENLABS_TTS_MODEL`, `ELEVENLABS_VOICE_PL`, `ELEVENLABS_VOICE_EN` (no values).
- `docs/api.md`: voice events, payloads, rules, full state fields. `docs/architecture.md`: status, Redis key, voice rules.

### Tests
- `apps/api/test/voice.e2e-spec.ts` (socket.io-client, real PostgreSQL and Redis, fake LLM, fake voice clients):
  - `006/A1`: "A1: turns the recording into a user message with source VOICE and starts an agent turn".
  - `006/A2`: "A2: follows each agent message with its audio, after the message"; R7: "keeps the text answer and sends no audio when text to speech fails".
  - `006/A3`: "A3: gives INVALID_STATE while the agent thinks, without a transcription"; R4: "accepts a recording that started before the agent began to think".
  - `006/A4`: "A4: leaves no audio in the database, Redis, the logs or temp files after a voice turn" (captured stdout and stderr, all rows of the session, every Redis key, new files in the temp folder).
  - `006/A5`: "A5: gives VOICE_FAILED and stores no message for an empty text" and "... only spaces"; "A5: gives VOICE_FAILED when speech to text fails, and the user can type next".
  - `006/A6`: "A6: gives VALIDATION_FAILED for audio over 60 seconds, and accepts exactly 60 seconds"; 11 cases "gives VALIDATION_FAILED for ..." (mime type, missing or empty or text audio, audio over 2 MB, duration, unknown field).
  - `006/A9`: "A9: with the speaker off, agent messages come without audio and no text to speech call"; "A9: keeps the speaker off after a new session:join, and a new session starts with the voice on".
  - R5: "marks the user as recording until the recording is sent", "ends the recording when the user cancels it or the connection closes", "sends no agent audio while the user records, so the agent does not talk over the user".
  - Without keys: "reports voice as unavailable, sends no audio and answers a recording with VOICE_FAILED".
- `apps/api/src/voice/elevenlabs-voice.client.spec.ts` (stubbed `fetch`): request format, language, HTTP errors without the key. `voice.module.spec.ts`: ElevenLabs with all variables, failure at start when one is missing, offline without a key.
- `apps/api/src/harness/harness.service.spec.ts` ("recording (spec 006/R5)", 5 tests) and `interview-plan.spec.ts` (`isOwnInitiative`).
- `apps/web/src/pages/SessionPage.voice.test.tsx` (16 tests): mouse hold and release (US1, voice label), Space and Enter, stop at 60 s, disabled while thinking, audio in order with "Agent mówi" (US2), no audio during a recording, flag ended after a failed send, `VOICE_FAILED` message, microphone refused, early release, note text and empty browser storage (US3), speaker switch off and its label, playback stopped when switched off, switch disabled outside `IN_PROGRESS`, switch off from the joined state, no voice on the server.

### Verification
- `pnpm --filter api test`: 66 of 66 passed (12 suites).
- `pnpm --filter api test:e2e` with `DATABASE_URL=.../productlab_t15` and `REDIS_URL=redis://localhost:6379/13`: 103 of 103 passed (8 suites). The voice and live session suites also passed 2 more times in a row (51 of 51).
- `pnpm --filter api typecheck`: exit 0. `pnpm --filter api lint`: exit 0. `pnpm --filter api prisma:check`: "No difference detected." (no schema change).
- `pnpm --filter web test`: 48 of 48 passed (5 files). `pnpm --filter web typecheck`: exit 0. `pnpm --filter web lint`: exit 0. `pnpm --filter web build`: built.
- Harness coverage (jest `--coverage` on `src/harness`): 90.5% of statements, 93.3% of lines. `harness.service.ts` 98% of lines, `interview-plan.ts` 100%.
- Mutation checks: removing the thinking check in `voice:send` made A3 fail. Removing the speaker switch check made A9 fail. Removing the `blocked` rule from "Mów" made 2 web tests fail.
- Manual, Playwright (Chromium with a fake microphone) against `node dist/main.js` on port 3015 and the Vite dev server on port 5115:
  - Without ElevenLabs variables: the api logs "ELEVENLABS_API_KEY is not set. Voice answers and the agent voice are off.". In the session, "Mów" and the speaker switch are disabled, the note explains it, typed messages work. No horizontal scroll at 360 px.
  - With dummy ElevenLabs values (no network path to ElevenLabs, so every call fails): holding "Mów" shows the red button with a pulse and "Nagrywanie… Puść „Mów”, aby wysłać." (`aria-pressed` true). Release sent `voice:recording` and `voice:send` with `audio/webm;codecs=opus`, about 2,100 ms and 6,975 bytes of binary audio. The screen showed "Nie udało się rozpoznać nagrania. Spróbuj ponownie albo napisz odpowiedź.". Holding Space recorded too. The failed text to speech left the agent text. The speaker switch turned off and stayed off after a reload. `localStorage` was empty. The api log had warnings with "fetch failed" and no audio. I ran it again after the review fixes with the same result.
- The UI prototype on claude.ai was not reachable. "Mów", the recording state and the voice label follow the spec text for artboard "2.2 Odpowiedź głosem", not the artboard. The speaker switch has no artboard; it uses the style of the header buttons. The author should compare them.
- `/code-review` (medium) on the branch found 3 important issues and 5 small ones. All are fixed: audio during a recording, the speaker switch outside `IN_PROGRESS`, a recording lost when the agent began to think during it, the recheck after the interviewer call, the flag after a failed client send, the microphone release when `MediaRecorder` fails, the polling size limit, and the read-modify-write of the live state (now an own key).

### Open issues
- `006/A7` and `006/A8` are not done. They need real ElevenLabs keys, models and voices (T02, open). No real ElevenLabs call was made. The request format (`/v1/speech-to-text` multipart with `model_id`, `language_code`, `tag_audio_events=false`; `/v1/text-to-speech/<voice>?output_format=mp3_44100_128` with `text` and `model_id`) is checked only with a stubbed `fetch`. T02 or T24 should make real calls and measure A8.
- The server cannot measure the audio length without a decoder library. It trusts `durationMs` from the client (1 to 60,000) and limits the audio to 2,000,000 bytes. A changed client could send longer audio below 2 MB. The author may accept this or approve a library.
- New contract parts that the spec did not name: `durationMs` in `voice:send`, `mimeType` in `agent:audio`, the client event `voice:recording` (needed for `006/R5`), and `voiceOutput` and `voiceAvailable` in the full state. They are in `docs/api.md`. The author should confirm them.
- The accepted early recording (a recording announced before the agent began to think) is a small extension of `006/R4`. It came from the review: without it a long answer is lost. The author may prefer the strict rule.
- Agent audio that arrives while the user records is dropped, not played later. The text stays.
- If Redis loses its data, the speaker switch is on again (the rest of the live state is rebuilt from PostgreSQL; the switch is not stored there).
- Between an agent `message:new` and its `agent:audio` (a few seconds of text to speech), "Mów" is enabled. A press then drops that audio. With real keys the author should check if this feels right (A7).
- Recording in Safari uses `audio/mp4`. It was not tried. Only Chromium was used.

### For the next agents
- T06 and T07 (own-initiative triggers: board change, silence, timers): add the trigger to `TurnTrigger`. `isOwnInitiative()` treats every trigger except `start` and `user-message` as own-initiative, and `HarnessService.takeTurn` already skips such turns while `isRecording(sessionId)` is true, before and after the interviewer call. The harness tests use `'silence' as TurnTrigger`; replace the cast with the real trigger at merge.
- T07 (silence timer): a recording is user activity. Use `HarnessService.isRecording(sessionId)` to postpone the silence trigger.
- Live state: the speaker switch is not in `LiveSessionState`. It is `SessionStateStore.getVoiceOutput` and `saveVoiceOutput` under its own key, so T06 and T07 can change the JSON shape freely. Implement both methods in any new store.
- Merge notes: this branch changes `realtime.gateway.ts` (constructor gets `SpeechToText` and `TextToSpeech`, `join` and `start` add voice fields, the bus subscriber also speaks), `harness.service.ts`, `sessions.service.ts` (`addUserMessage` has a 4th parameter `source`), `session-state.store.ts`, `test/test-app.ts` (overrides `speechToText` and `textToSpeech`, fakes by default), `SessionPage.tsx` (`Conversation` has a `voice` prop; the header of the panel is now a `div` with the switch) and `test-helpers.ts` (`voiceOutput`, `voiceAvailable` in `createdState`).
- Every e2e app now has fake voice clients by default, so every agent message in other suites is followed by `agent:audio`. Tests that count all events must ignore it.
- Web tests mock `../voice/recorder` (`startRecording`) and `../voice/player` (`playAudio`) like `../session-socket`. See `SessionPage.voice.test.tsx`. `waitFor` and `findBy` need real timers; turn on fake timers after the page opened.
