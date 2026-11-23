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

Business Case is not a separate mode. Its questions overlap with the other modes. We decided not to force a fourth mode with invented content.

## Difficulty levels

`JUNIOR`, `MID`, `SENIOR`. The level changes the task complexity, the number of new requirements and how strict the evaluation is. It does not change the session flow.

## Session flow

1. The user logs in.
2. The user fills in the session form: mode, level, conversation language (Polish or English), live notes panel on or off.
3. The system picks a random task that matches the mode and level. Tasks the user has not solved yet come first.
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
| F3 | Task | The user gets a task that matches the choice from F2. |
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

| Phase | Board elements |
|---|---|
| Product sense | Cards: users, problems, goals, metrics, features |
| UI | Screen frames with simple blocks and navigation arrows. No pixel-level design. |
| System design | Components (client, service, database, cache, queue) and connections |

**Time**
- Each phase has a time limit, for example 15 minutes.
- The phase limit is soft: when it passes, the agent proposes the next phase.
- The session limit is the sum of the phase limits. It is hard: when it passes, the session ends.
- The user gets a warning 5 minutes before the session ends.

**Voice**
- The user holds a "talk" button to speak. The user cannot interrupt the agent.
- The system does not store recordings. It stores only the text.

**Tasks**
- Tasks come from a catalog in the database. An admin manages the catalog.
- Each task has: text, supported modes, level, hidden notes for the interviewer (expected topics and 3 to 4 planned new requirements).
- Each session uses 1 to 2 planned requirements, picked at random. A second attempt at the same task is therefore not identical.

**Result**
- Every criterion gets a score from 1 to 5 with a justification.
- The overall score is from 0 to 100 and is calculated from the criteria.
- The result also lists 3 strengths and 3 things to improve.
- The result has the same structure in every mode. Only the list of criteria differs.
- If the session time passes and the session has no message and no board element, the session is marked as abandoned and gets no score.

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
- The `ADMIN` role manages the task catalog.

## Delivery plan (draft)

The author has not yet confirmed which items move between iterations. After each iteration the app works from start to end.

| Iteration | Content |
|---|---|
| 1. MVP | Login. System Design mode only. Tasks loaded by a seed script. Board, text conversation, requirements list, live notes. Triggers: user message, board change, session time. End button and time limit, background evaluation, result view. Simple session history. Board autosave and resume. Docker for PostgreSQL and Redis. GitHub Actions with tests and lint. |
| 2. Additions | Voice. Product sense and UI phases, Product Sense and Product Decomposition modes, phase changes. Silence and phase timer triggers. Admin role and task panel. Progress view. Cache. Profile edit, session delete, account delete. Conversation language and live notes switch. Evaluation retry. Mobile layouts. Rate limiting. |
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
| Result | The score of a session with feedback. |

## Open product decisions

The author decides these. Do not assume an answer. Record the decision in this file.

- Evaluation criteria for each phase.
- Exact board palettes (element types and their fields) for each phase.
- Exact time limit for each phase.
- What moves between iterations in the delivery plan.
