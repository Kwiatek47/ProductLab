# ProductLab: requirements

Functional and non-functional requirements. Product context is in [product.md](product.md), technical context in [architecture.md](architecture.md).

Values marked "(proposed)" were proposed on 2026-11-23 and are not yet confirmed by tests or a prototype.

## Functional requirements

| ID | Requirement |
|---|---|
| FR1 | Register and log in with email and password. Log out. |
| FR2 | Edit the profile. Delete the account with all its data. |
| FR3 | Roles `USER` and `ADMIN`. An admin creates, edits and archives tasks, and changes the role of other users. |
| FR4 | Session form: mode, level, conversation language, live notes panel. A user has at most one active session. |
| FR5 | The user picks a task from the list of active tasks, or gets a random task that matches mode and level. For a random pick, tasks the user has not solved come first. 1 to 2 planned requirements per session. |
| FR6 | One board per phase, with the phase palette. Add, edit, delete and connect elements. |
| FR7 | Text conversation and voice conversation with a "talk" button. Playback of the agent voice. |
| FR8 | The agent asks questions, reacts to board changes, releases planned requirements, shows live notes and proposes the next phase. It never edits the board. |
| FR9 | Soft phase time limit, hard session time limit, warning 5 minutes before the session ends. The user confirms each phase change. |
| FR10 | The session ends with the End button or when the time limit passes. Evaluation runs in the background, with retry after failure. An empty session gets status `ABANDONED`. |
| FR11 | Result: each criterion scored 1 to 5 with a justification, overall score 0 to 100, 3 strengths, 3 things to improve. |
| FR12 | The session resumes after a page refresh. |
| FR13 | Session history: list, details, delete. |
| FR14 | Progress view: criterion scores over time. |

## Non-functional requirements

| ID | Area | Requirement |
|---|---|---|
| NFR1 | Performance | REST requests without AI calls: p95 under 300 ms (proposed). p95 means 95% of requests are faster. |
| NFR2 | Performance | First agent text reply: p95 under 6 s after the user message. Accepted by the author on 2026-11-25: the T24 trial measured p95 5.8 s with the chosen model (the target was 5 s). |
| NFR3 | Performance | Voice, from end of recording to agent voice: under 8 s (proposed). To be confirmed with a prototype. |
| NFR4 | Scale | 10 concurrent sessions on one `api` instance. |
| NFR5 | Reliability | Messages and live notes are never lost. After a crash, the board loses at most 30 s of work. |
| NFR6 | Reliability | AI failure: one retry, then a fallback sentence. The session continues. |
| NFR7 | Security | Passwords are hashed with argon2. The login cookie is `httpOnly`, `Secure` and `SameSite=Lax`. |
| NFR8 | Security | Every REST and WebSocket input is validated. Login limit: 5 attempts per minute per IP. |
| NFR9 | Security | API keys exist only in `api` and in environment variables. A resource of another user returns 404. |
| NFR10 | Privacy | Voice recordings are not stored. A user can delete all their data. |
| NFR11 | Usability | The interface is in Polish. Validation errors appear next to the field. Every action gives feedback. |
| NFR12 | Responsive design | Phone from 360 px wide (proposed): setup, history, results, read-only session view. Tablet from 768 px and desktop: full board editing. |
| NFR13 | Compatibility | Last 2 versions of Chrome, Firefox, Safari and Edge (proposed). |
| NFR14 | Maintainability | TypeScript `strict`, no `any`. Lint, typecheck and tests run in CI on every change. |
| NFR15 | Testing | Test coverage of the harness code (board translator, interview plan) at least 80% (proposed). |
| NFR16 | Deployment | The whole app runs in Docker and starts with one `docker compose up`. Images are pushed to GitHub Container Registry. |
| NFR17 | Cost | OpenAI cost per session (interviewer and evaluator calls) under 0.10 USD. The ElevenLabs voice cost is not counted (decided by the author on 2026-11-25 after the T24 trial). |
