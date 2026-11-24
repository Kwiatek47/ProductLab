# ProductLab: product

Author: Antoni Kwiatek (s203548). Course: Internet Programming (Programowanie w Internecie).

This file is the source of truth for WHAT we build. HOW we build it is in [architecture.md](architecture.md).

## Goal

ProductLab is a web platform for practising job interviews. The user solves a task on an interactive whiteboard. An AI interviewer runs the conversation. At the end the user gets a score with feedback.

## Interview modes

| Mode | Code id | Phases, in order |
|---|---|---|
| Product Decomposition | `PRODUCT_DECOMPOSITION` | product sense, UI, system design |
| Product Sense | `PRODUCT_SENSE` | product sense |
| System Design | `SYSTEM_DESIGN` | system design |

A phase is the basic building block. A mode is an ordered list of phases. A phase works the same way in every mode that uses it: the same agent behaviour, the same board palette and the same evaluation criteria.

Every phase has a time limit of 15 minutes (decided 2026-11-24). A Product Decomposition session therefore lasts 45 minutes. A Product Sense or System Design session lasts 15 minutes.

Business Case is not a separate mode. Its questions overlap with the other modes. We decided not to force a fourth mode with invented content.

## Difficulty levels

`JUNIOR`, `MID`, `SENIOR`. The level changes the task complexity, the number of new requirements and how strict the evaluation is. It does not change the session flow.

## Session flow

1. The user logs in.
2. The user fills in the session form: mode, level, conversation language (Polish or English), live notes panel on or off.
3. The user picks a task from the list, or the system picks a random task that matches the mode and level. For a random pick, tasks the user has not solved yet come first.
4. The session runs phase by phase. Each phase has its own board and its own time limit.
5. The agent asks questions, reacts to board changes, adds new requirements and shows short live notes.
6. The user answers by text or by voice.
7. When the phase work is done or the phase time is up, the agent proposes the next phase. The user confirms.
8. The session ends when the user clicks End or when the session time limit passes.
9. The system evaluates the session in the background and shows the result.
10. The system saves everything. The user can see the history and the progress.

## Functional scope

| ID | Feature | Description |
|---|---|---|
| F1 | Account and login | Only logged-in users can run sessions. |
| F2 | Session setup | Choice of mode, level, conversation language and live notes. |
| F3 | Task | The user picks a task from the list or gets a random task that matches the choice from F2. |
| F4 | Whiteboard | Diagrams, notes and connections between elements. One board per phase. |
| F5 | AI agent | Reads the board and the conversation, asks questions, adds new requirements, gives live notes. |
| F6 | Text and voice conversation | Answers by text or voice. ElevenLabs converts speech to text and text to speech. |
| F7 | Session evaluation | Score with feedback after the session. |
| F8 | History and progress | Saved tasks, boards, conversations and results. Progress view. |

Detailed functional and non-functional requirements are in [requirements.md](requirements.md). Each feature gets its own spec in [specs/](specs/README.md) before implementation.

## Product rules

**Agent**
- In the conversation, the agent acts as an interviewer.
- Short live notes appear in a separate panel. The user can turn the panel off in the session form.
- The agent never edits the user's board. New requirements go to a separate list next to the board.

**Boards**

Each phase has its own board with its own palette:

| Phase | Element types (code key: Polish label) | Fields | Connections |
|---|---|---|---|
| Product sense | `user`: Użytkownik, `problem`: Problem, `goal`: Cel, `metric`: Metryka, `feature`: Funkcja | `text` | Arrows between any cards, optional `label` |
| UI | `screen`: Ekran | `title`, ordered list of blocks. Block kinds: `map`, `legend`, `button`, `text`, `list` | Navigation arrows between screens, optional `label` |
| System design | `client`: Klient, `service`: Serwis, `db`: Baza danych, `cache`: Cache, `queue`: Kolejka | `text` | Connections between components, optional `label`, for example "reads" |

No pixel-level design in the UI phase. The palettes were decided on 2026-11-24 from the UI design.

**Evaluation criteria** (decided 2026-11-24)

| Phase | Criterion key | Polish name |
|---|---|---|
| Product sense | `user_understanding` | Zrozumienie użytkownika |
| Product sense | `problem_definition` | Definicja problemu |
| Product sense | `success_metrics` | Metryki sukcesu |
| UI | `flow_completeness` | Kompletność przepływu |
| UI | `interface_simplicity` | Prostota interfejsu |
| System design | `components_responsibilities` | Komponenty i odpowiedzialności |
| System design | `scaling` | Skalowanie |
| System design | `requirement_reaction` | Reakcja na nowe wymagania |

A session is scored on the criteria of the phases it ran.

**Time**
- Each phase has a time limit of 15 minutes.
- The phase limit is soft: when it passes, the agent proposes the next phase.
- The session limit is the sum of the phase limits. It is hard: when it passes, the session ends.
- The user gets a warning 5 minutes before the session ends.

**Voice**
- The user holds a "talk" button to speak. The user cannot interrupt the agent.
- The system does not store recordings. It stores only the text.
- A speaker switch in the conversation turns the agent voice on or off. It is on when a session starts (decided 2026-11-24).

**Tasks**
- Tasks come from a catalog in the database. An admin manages the catalog.
- The user sees the list of active tasks with their modes, level, own status (new, tried, solved) and best score. The user never sees the hidden notes.
- The user starts a session in two ways: picks a task from the list, or uses quick start, which picks a random task for the chosen mode and level. Tasks the user has not solved come first.
- A task counts as solved when the user has a `COMPLETED` session for it.
- Each task has: text, supported modes, level, hidden notes for the interviewer (expected topics and 3 to 4 planned new requirements).
- Each session uses 1 to 2 planned requirements, picked at random. A second attempt at the same task is therefore not identical.

**Result**
- Every criterion gets a score from 1 to 5 with a justification.
- The overall score is from 0 to 100. Code calculates it from the criteria: `round((s - 1) / 4 * 100)`, where `s` is the average of all criterion scores. Every criterion has the same weight.
- The result also lists 3 strengths and 3 things to improve.
- The result has the same structure in every mode. Only the list of criteria differs.
- If a session ends with no user message and no board element, it is marked as abandoned and gets no score. This applies when the session time passes and when the user clicks End (decided 2026-11-24).

**Sessions**
- A user can have at most one active session.
- After a page refresh the session resumes. The clock keeps running.

**Devices**
- Session setup, history and results work fully on phones.
- On a phone, the session screen shows the conversation and a read-only board.
- Full board editing works on tablets and desktops.

**Language**
- The user interface is in Polish.
- The conversation is in Polish or English. The user chooses it for each session.

**Accounts**
- Login with email and password.
- Users can edit their profile, delete their own sessions and delete their account with all data.
- The only admin cannot delete their account. Another user must get the `ADMIN` role first, so the app always has at least one admin (decided 2026-11-24).
- The `ADMIN` role manages the task catalog and changes the role of other users (decided 2026-11-24). An admin does not see the content of other users' sessions.

## Delivery plan

The author confirmed this split on 2026-11-24. Iterations 1 and 2 are in scope now. After each iteration the app works from start to end. The tickets and their order are in [plans/execution-plan.md](plans/execution-plan.md).

| Iteration | Content |
|---|---|
| 1. MVP | Login. System Design mode only. Tasks loaded by a seed script. Board, text conversation, requirements list, live notes. Triggers: user message, board change, session time. End button and time limit, background evaluation, result view. Simple session history. Board autosave and resume. Docker for PostgreSQL and Redis. GitHub Actions with tests and lint. |
| 2. Additions | Voice. Product sense and UI phases, Product Sense and Product Decomposition modes, phase changes. Silence and phase timer triggers. Admin role, task panel and role changes. Progress view. Cache. Profile edit, session delete, account delete. Conversation language and live notes switch. Evaluation retry. Mobile layouts. Rate limiting. |
| 3. Additions+ | Open microphone with interruptions. Streamed answers. Tasks generated by AI. Board history and session replay. Event queue in Redis and several API instances. OAuth login. More modes. |

Iteration 2 is required for the course grade: without it there are no points for PUT and DELETE, caching, role-based authorization and mobile layouts.

## Glossary

| Term | Meaning |
|---|---|
| Session | One interview of the user with the agent, from receiving the task to the result. |
| Mode | An ordered list of phases, for example Product Decomposition. |
| Phase | One stage of a session with its own goal, board, criteria and time limit. |
| Task | The problem the user solves in a session. |
| Board (whiteboard) | The work area with elements and connections. One per phase. |
| Agent | The AI interviewer, based on the OpenAI API. |
| Planned requirement | A new requirement prepared in the task, given by the agent during the session. |
| Live note | A short comment from the agent shown in the side panel during the session. |
| Quick start | Session start where the system picks a random task for the chosen mode and level. |
| Ticket | One vertical slice of work in `docs/plans/tickets/`, built by one agent. |
| Result | The score of a session with feedback. |

## UI design

The screens and session states are in the UI prototype on claude.ai (Design canvas "ProductLab UI prototype", pages "Flow" and "Sesja: stany"). Specs name its artboards. On 2026-11-24 the author settled the differences between the prototype and these docs: task list plus random pick, admin manages catalog and roles only, 15 minutes per phase, the criteria and palettes above. The prototype's admin retry of evaluations and its live session overview are not built.

## Open product decisions

The author decides these. Do not assume an answer. Record the decision in this file.

- None at the moment.
