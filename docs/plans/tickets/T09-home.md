---
id: T09
title: Home - task list and quick start
type: AFK
status: in-progress
iteration: 1
wave: 2
group: W2-A
blocked_by: [T05]
specs: ["002", "003"]
stories: ["002/US2", "003/US1", "003/US2", "003/US5"]
integration: ""
---

# T09: Home - task list and quick start

## Goal

The user sees the tasks with their status and best score, starts a session on a chosen task or with quick start, and is taken back to an active session.

## Scope

- Spec requirements: `002/R5`, `003/R2`.
- api: `GET /api/tasks/available` with own status and best score, `taskId` in `POST /api/sessions`.
- web: home page from artboard "2. Strona główna" with the tabs "Zadania" and "Szybki start", the task dialog, "Losuj z listy", the active session banner, and the "Panel admina" button for admins (the panel is T10).

## Out of scope

- Tabs "Historia" (T13) and "Postępy" (T18). Language and live notes controls (T20). Cache (T21).

## Acceptance criteria

- [ ] `002/A6`: Own status `SOLVED`, `TRIED`, `NEW` and best score are right; no hidden notes.
- [ ] `002/A7`: Filters `mode`, `level`, `status` work.
- [ ] `002/A11`: Manual: filters, search, "Losuj z listy" and the solved counter.
- [ ] `003/A2`: Task without the mode gives 400; archived task gives 404.
- [ ] `003/A8`: Manual: task dialog and quick start open the brief; "Wróć" leaves no active session.
- [ ] `003/A9`: Manual: active session banner opens the session.

## Test boundaries

- `GET /api/tasks/available` through supertest with real PostgreSQL.
- Home page behaviour through Vitest with a mocked API.

## Files and hotspots

- `apps/api/src/catalog`, `apps/api/src/sessions` (create), home page in `apps/web`.

## Handoff

Filled by `/handoff` when the ticket is implemented.
