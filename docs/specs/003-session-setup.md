# 003: Session setup

- Status: `implemented`
- Date: 2026-11-24
- Features from [product.md](../product.md): F2, F3
- Requirements from [requirements.md](../requirements.md): FR4, FR5, NFR11, NFR12

## Goal

The user starts an interview in a few clicks, either on a chosen task or on a random one, with the mode, level, language and live notes they want.

## Scope

The task dialog, quick start, session creation, task draw, choice of planned requirements, the one-active-session rule, the brief before start.

## Out of scope

- The live session after "Zaczynamy" (spec 005).
- The task list itself (spec 002).

## User stories

1. US1: As a user I want to start a session on a task I picked from the list, choosing one of its modes.
2. US2: As a user I want quick start to give me a random task for my mode and level, preferring tasks I have not solved.
3. US3: As a user I want to choose the conversation language and turn the live notes panel on or off.
4. US4: As a user I want to read the task, the phases and the time limit before the clock starts.
5. US5: As a user I want to be taken back to my active session instead of starting a second one.

## Functional requirements

- R1: `POST /api/sessions` takes mode, level, language (`PL`, `EN`), liveNotes (true or false) and an optional taskId. It creates the session with status `CREATED`, one `SessionPhase` per phase of the mode in order, and stores the definition version.
- R2: With taskId, the task must be active and support the mode. The session level is the task level.
- R3: Without taskId, the system draws a random active task that supports the mode and has the level. Tasks the user has never `COMPLETED` come first. Only if all are solved does it draw from all matching tasks.
- R4: At creation, the system picks 1 or 2 of the task's planned requirements at random and stores them as `Requirement` rows that are not yet released.
- R5: A user has at most one active session: status `CREATED` or `IN_PROGRESS`. A second create returns 409 with the id of the active session.
- R6: The language default comes from the user's default language. Live notes default to on.
- R7: A `CREATED` session can be deleted by its owner (`DELETE /api/sessions/:id`). This is how "Wróć" in the brief leaves without starting.
- R8: Random sources are injectable so that tests can fix the draw.

## User interface

- Artboard "2. Strona główna", task dialog (opens from the task list): title, level, text, own status, mode choice (only the task's modes, with phase list and time), language, live notes switch, "Anuluj" and "Rozpocznij sesję".
- Tab "Szybki start": 1. mode (with phases and time), 2. level, 3. language, 4. live notes, a one-line summary and "Wylosuj i zacznij".
- Both buttons create the session and open the session screen in the brief state: artboard "1.1 Zadanie przed startem · CREATED" (page "Sesja: stany"): task text, phases with limits, the note that the agent never edits the board, total time and that the clock starts on "Zaczynamy". "Wróć" deletes the `CREATED` session and returns home.
- If the user has an active session, the home page shows a banner with "Wróć do sesji". A 409 on create opens that session.
- Quick start for a mode and level with no task shows "Brak zadań dla tego trybu i poziomu."
- In iteration 1, the language choice and the live notes switch are hidden: language is the user's default and live notes are on.

## Contracts

### Data model

- `Session`: id, userId, taskId, mode, level, language, liveNotes, status, definitionVersion, createdAt, startedAt, endedAt, deadlineAt.
- `SessionPhase`: id, sessionId, order, phaseKey, status (`PENDING`, `ACTIVE`, `DONE`), board (JSON), boardVersion, startedAt, endsAt, endedAt.
- `Requirement`: id, sessionPhaseId (null until released), sessionId, text, releasedAt (null until released).

### REST API

As in [api.md](../api.md): `POST /api/sessions` (with optional `taskId`), `DELETE /api/sessions/:id`, `GET /api/sessions?status=CREATED,IN_PROGRESS` for the banner.

## Edge cases and errors

- taskId of an archived or unknown task: 404. Task does not support the mode: 400.
- No task for mode and level: 404 with message "no task".
- Unknown mode key, level or language: 400.
- Delete of an `IN_PROGRESS` session: 409 (api.md).

## Acceptance criteria

- [ ] A1 (R1): Create with valid data returns 201 with status `CREATED`, phases in the mode's order, and the definition version.
- [ ] A2 (R2): Create with a taskId whose task does not support the mode returns 400; with an archived task, 404.
- [ ] A3 (R3, R8): With a fixed random source and tasks A (solved) and B (new) matching, the draw returns B. With only solved tasks, it returns one of them.
- [ ] A4 (R4, R8): A created session has 1 or 2 unreleased requirements taken from the task's planned requirements.
- [ ] A5 (R5): A second create while one session is `CREATED` or `IN_PROGRESS` returns 409 with the active session id.
- [ ] A6 (R6): Without language in the body, the session uses the user's default language.
- [ ] A7 (R7): The owner deletes a `CREATED` session (204), and can then create a new one.
- [ ] A8 (UI): Manual: from the task dialog and from quick start, the session opens in the brief state with the right task, phases and total time. "Wróć" returns home and no active session remains.
- [ ] A9 (UI): Manual: with an active session, the home page shows "Wróć do sesji", and it opens the session.
- [ ] A10 (UI, iteration 2): Manual: the language choice and the live notes switch are visible in both forms, and their values reach the created session.
- [ ] A11 (NFR12): Manual: the task dialog and quick start work at 360 px width.

## Open questions

- None.
