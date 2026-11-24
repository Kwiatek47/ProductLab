# 005: Live interview

- Status: `draft`
- Date: 2026-11-24
- Features from [product.md](../product.md): F5, F6 (text part)
- Requirements from [requirements.md](../requirements.md): FR8, FR9, FR10 (end part), FR12, NFR2, NFR4, NFR5, NFR6, NFR11, NFR15

## Goal

An AI interviewer runs the session like a recruiter: it asks, reacts to the board, adds new requirements, gives live notes and moves through the phases, while code keeps control of time and flow.

## Scope

Joining and starting a session, text conversation, the harness (session queue, board translator, interview plan, interviewer), triggers, planned requirements, live notes, phase changes, session clock, warning, end, abandon, resume.

## Out of scope

- Voice (spec 006). Evaluation and the result (spec 007).
- Streamed answers, interruptions, several API instances (iteration 3).

## User stories

1. US1: As a user I want to start the conversation when I am ready, and see the agent's first question.
2. US2: As a user I want to answer by text and get a reply that follows my answers and my board.
3. US3: As a user I want to receive new requirements during the session, in a list next to the board.
4. US4: As a user I want short live notes about my work, if I turned them on.
5. US5: As a user I want to move to the next phase when the work is done or the phase time is up, after I confirm.
6. US6: As a user I want to see the phase and session clocks, get a warning 5 minutes before the end, and end the session myself.
7. US7: As a user I want the session to continue after a refresh or a lost connection, with the clock still running.

## Functional requirements

Joining and flow
- R1: `session:join` checks that the session belongs to the user (else `NOT_FOUND`) and returns the full state: session, task text, phases with boards and end times, messages, released requirements, live notes, deadlines, pending phase proposal, and whether the agent is thinking.
- R2: `session:start` is allowed only in `CREATED`. It sets `IN_PROGRESS`, starts the first phase, sets the session deadline to now plus the sum of phase limits, and makes the agent ask its first question.
- R3: `message:send` with 1 to 2000 characters stores the message, emits `message:new` and puts the event on the session queue.

Harness
- R4: The session queue handles the events of one session one at a time. If a newer event arrives while the interviewer call runs, the older answer is dropped and not shown.
- R5: The board translator turns a board into short text: elements by type, connections with labels, unconnected elements, and the changes since the last agent turn. Moving or resizing is not a change.
- R6: The interview plan tracks the current phase, time, covered topics and requirements, and gives the interviewer one hint per turn.
- R7: Triggers on the queue: user message, board change (10 seconds after the last change), silence (60 seconds without a user message or board change), phase timer. The agent always answers a user message. On its own (all other triggers) it speaks at most once every 20 seconds, and never while the user records (spec 006).
- R8: One interviewer call per turn, through `LlmClient`. Context: phase definition, task with hidden notes, current board text with changes, conversation so far, boards of earlier phases as text, the plan hint, level and language. The answer has `say`, `notes`, `coveredTopics`, `requestPhaseChange`.
- R9: The answer must match the schema. On failure, retry once, then send a fixed fallback sentence in the session language (NFR6). The session continues.
- R10: `agent:thinking` is true while the interviewer call runs and false after.

Requirements and notes
- R11: The plan releases the session's planned requirements (spec 003, R4). Requirement k of n is released at the first agent turn after k / (n + 1) of the session time has passed and after the user sent at least 2 messages (proposed). The agent says that a new requirement is in the list. The server emits `requirement:new` and stores the phase and time.
- R12: With live notes on, each interviewer `notes` item (criterion key of the current phase, sentiment `POSITIVE` or `NEGATIVE`, text up to 120 characters) is stored as an `Observation` and emitted as `observation:new`. With live notes off, the context asks for no notes and none are emitted.

Phases and time
- R13: The phase limit is soft. When it passes, or the interviewer sets `requestPhaseChange` and the current phase is not the last, the server emits `phase:proposed`.
- R14: `phase:respond` with `accept: true` saves the board, ends the phase, starts the next one and emits `phase:changed` with its end time. With `accept: false`, the session continues and the next proposal comes at the earliest 3 minutes later (proposed).
- R15: The session limit is hard. 5 minutes before the deadline the server emits `timer:warning`. At the deadline the session ends.
- R16: `session:end` by the user ends the session. The UI asks for confirmation first.
- R17: When the session ends, boards are saved and the status becomes `EVALUATING`, or `ABANDONED` if the deadline passed and the session has no user message and no board element. `session:status` is emitted.
- R18: Deadlines are timestamps in Redis. A refresh, a reconnect or an API restart does not stop or reset the clock. Timers are rebuilt from the timestamps after a restart.
- R19: Messages and live notes are written to PostgreSQL before they are emitted (NFR5).
- R20: The harness reads and writes only through Sessions, and publishes only on the event bus (architecture.md, "Rules").

## User interface

Page "Sesja: stany" of the UI design:
- "1.2 Pierwsze pytanie agenta": first agent message, empty board with the hint, empty lists.
- "2.1 Praca na tablicy i rozmowa": conversation, "Nowe wymagania" list with phase and time, "Notatki na żywo" panel with criterion and plus or minus mark, collapsible.
- "2.3 Koniec czasu fazy, propozycja kolejnej": phase clock turns orange, a card "Agent proponuje przejście do fazy X" with "Przejdź dalej" and "Jeszcze chwilę".
- "2.4 Utrata połączenia i wznowienie": banner, actions disabled, clock keeps running.
- "2.5 Ostatnie 5 minut, agent myśli": warning banner, session clock orange, thinking dots, Send disabled.
- "3.1 Potwierdzenie końca": "Zakończyć sesję?" with "Wróć do rozmowy" and "Zakończ i oceń".
- Header: task title, mode, level, language, phase stepper, phase clock, session clock, "Zakończ".

## Contracts

### Data model

- `Message`: id, sessionPhaseId, role (`USER`, `AGENT`), source (`TEXT`, `VOICE`), text, createdAt.
- `Observation`: id, sessionPhaseId, criterionKey, sentiment, text, createdAt.
- `Requirement`: from spec 003; released rows get sessionPhaseId and releasedAt.

### WebSocket events

As in [api.md](../api.md). This spec adds `source` to `message:new`, `sentiment` values `POSITIVE` and `NEGATIVE`, and the error codes table in api.md.

### External calls (OpenAI, ElevenLabs)

Interviewer: one OpenAI call per turn through `LlmClient`, structured output with the schema in R8. Model: open decision (architecture.md).

## Edge cases and errors

- `session:start` twice: `INVALID_STATE`. Events for a session of another user: `NOT_FOUND`.
- Message of 0 or 2001 characters: `VALIDATION_FAILED`.
- OpenAI timeout or error: same as a schema failure (R9).
- `phase:respond` without a pending proposal: `INVALID_STATE`.
- Deadline passes during an interviewer call: the answer is dropped, the session ends.

## Acceptance criteria

- [ ] A1 (R1): `session:join` on a session of another user gives `NOT_FOUND`. On own session it returns the full state.
- [ ] A2 (R2, R10): `session:start` sets `IN_PROGRESS` and the deadline, emits `agent:thinking` true then false, and the first `message:new` from the agent. A second start gives `INVALID_STATE`.
- [ ] A3 (R3, R8, R19): A user message produces one interviewer call with the context fields of R8 and one agent `message:new`; both messages are in PostgreSQL.
- [ ] A4 (R4): With a slow fake LLM, a second user message during the first call leads to one shown agent answer, for the second message.
- [ ] A5 (R5): Translator unit tests: types, connections with labels, unconnected elements and changes; a move-only change gives no change line.
- [ ] A6 (R7): With a fake clock: a board change triggers a turn 10 s after the last change; two own-initiative turns are at least 20 s apart; a user message always gets an answer.
- [ ] A7 (R9): An invalid LLM answer is retried once; two invalid answers send the fallback sentence and the session continues.
- [ ] A8 (R11): With a fixed random source and fake clock, 2 planned requirements are released after 1/3 and 2/3 of the session time, each with `requirement:new`, phase and time.
- [ ] A9 (R12): With live notes on, notes are stored and emitted; with live notes off, no `observation:new` is emitted.
- [ ] A10 (R13, R14): Multi-phase mode: phase timer or `requestPhaseChange` emits `phase:proposed`; accept emits `phase:changed` and saves the board; decline delays the next proposal by 3 minutes; no proposal in the last phase.
- [ ] A11 (R15, R16, R17): `timer:warning` comes 5 minutes before the deadline; at the deadline the status becomes `EVALUATING`; an empty session becomes `ABANDONED`; `session:end` ends the session.
- [ ] A12 (R18): After an API restart in a test, the deadline and the pending timers are rebuilt from Redis.
- [ ] A13 (NFR15): Coverage of the board translator and interview plan is at least 80%.
- [ ] A14 (UI): Manual: state 1.2 appears after "Zaczynamy", and a text exchange with the agent works with a fake or real LLM.
- [ ] A15 (UI): Manual: refresh during a session and a cut network both resume the session with the clock still running (state 2.4).
- [ ] A16 (UI, iteration 2): Manual: in Product Decomposition, state 2.3 appears and both buttons work.
- [ ] A17 (UI, iteration 2): Manual: the live notes panel is hidden when live notes are off, and the conversation follows the chosen language.
- [ ] A18 (R7, iteration 2): With a fake clock, 60 s without a user message or board change triggers an agent turn.
- [ ] A19 (UI): Manual: in state 2.1, a released requirement appears in "Nowe wymagania" with phase and time, and live notes appear in their panel.
- [ ] A20 (UI): Manual: state 2.5 shows the warning, the orange clock and the thinking dots with Send disabled; state 3.1 asks before ending.

## Open questions

- If the user clicks "Zakończ" on a session with no user message and no board element, is it `ABANDONED` (no evaluation) or evaluated? Proposal: `ABANDONED`, the same as when the time passes.
