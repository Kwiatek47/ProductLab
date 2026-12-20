# 008: History and progress

- Status: `implemented`
- Date: 2026-11-24
- Features from [product.md](../product.md): F8
- Requirements from [requirements.md](../requirements.md): FR13, FR14, NFR1, NFR12

## Goal

The user sees every past session with its result and their progress over time, and can remove sessions they do not want to keep.

## Scope

Session history list, session details, session delete, progress statistics and view.

## Out of scope

- Session replay and board history (iteration 3).

## User stories

1. US1: As a user I want a list of my sessions with task, mode, level, date, status and score.
2. US2: As a user I want to open a past session and see its result, conversation, boards, requirements and live notes.
3. US3: As a user I want to delete a session from my history.
4. US4: As a user I want to see my progress: number of sessions, average score, solved tasks and how each criterion changes over time.

## Functional requirements

- R1: `GET /api/sessions` returns own sessions, newest first, paginated, with an optional `status` filter. Each item: id, task title, mode, level, language, status, created date, overall score or null.
- R2: `GET /api/sessions/:id` returns the details of an own session: task (without hidden notes), phases with boards, messages, released requirements, live notes, status and times.
- R3: `DELETE /api/sessions/:id` deletes an own session and everything below it. A session `IN_PROGRESS` returns 409.
- R4: `GET /api/progress` returns: number of sessions (`COMPLETED` only), average overall score, solved tasks and number of active tasks, the change between the first and the last overall score, and per criterion the list of scores by date.
- R5: `GET /api/progress` is cached per user in Redis for at most 10 minutes and deleted when the user gets a new result or deletes a session.
- R6: A session of another user returns 404 on every endpoint.
- R7: After a session delete from the details page, the home page opens on the "Historia" tab and shows the toast "Usunięto sesję.". The toast hides after about 4 seconds, and the user can close it. A reload or Back does not show it again (added 2026-12-20).

## User interface

Artboard "2. Strona główna":
- Tab "Historia": status filter, list with task, mode, level, date and either "X/100", "Oceniamy", "Ocena nieudana · Ponów" or "Porzucona". Clicking an item opens the result (spec 007 state 3.3) or the matching state screen. "Ponów" retries the evaluation (spec 007, R8).
- Session details: "Zobacz rozmowę i tablice" shows the conversation, the read-only boards per phase, the requirements and the live notes.
- Delete: action in the details with a confirmation that says it cannot be undone.
- Tab "Postępy": tiles for sessions, average score, solved tasks "X/Y" and points since the first session, and a chart "Kryteria w kolejnych sesjach (1 do 5)" with a trend per criterion.
- Items with status `EVALUATING` change to the result without a page reload when the user is on the page (on `session:status`, or by refetching the list every 10 seconds while such an item exists).

## Contracts

### REST API

`GET /api/sessions`, `GET /api/sessions/:id`, `DELETE /api/sessions/:id`, `GET /api/progress`, as in [api.md](../api.md).

## Edge cases and errors

- Empty history: the tab says there are no sessions yet and links to quick start.
- Progress with no `COMPLETED` session: tiles show 0 and the chart says there is no data yet.

## Acceptance criteria

- [ ] A1 (R1): The list returns only own sessions, newest first, with pagination `{ items, total, page, limit }` and the status filter.
- [ ] A2 (R2, R6): Details return conversation, boards, requirements and notes of an own session, no hidden notes, and 404 for another user's session.
- [ ] A3 (R3): Delete of an own ended session returns 204 and removes its rows; delete of an `IN_PROGRESS` session returns 409.
- [ ] A4 (R4): For results 58, 71 and 66 in that order, progress shows 3 sessions, average 65, change +8, and one score list per criterion in date order.
- [ ] A5 (R5): A second progress call within 10 minutes is served from Redis; after a new result or a delete, the next call reads PostgreSQL.
- [ ] A6 (UI): Manual: the history tab shows every status label from the design, opens the result, and shows the conversation and boards.
- [ ] A7 (UI): Manual: deleting a session after confirmation removes it from the list.
- [ ] A8 (UI, iteration 2): Manual: the progress tab shows the tiles and the criteria chart, matching the API values.
- [ ] A9 (NFR12): Manual: history, details and progress work at 360 px width.
- [ ] A10 (NFR1): The list and progress endpoints answer in under 300 ms at p95 with 50 sessions of one user (local measurement).
- [ ] A11 (R7): After a session delete, the "Historia" tab shows the toast "Usunięto sesję.". The navigation state no longer holds the notice, so the toast does not show again (added 2026-12-20).

## Open questions

- None.
