---
id: T10
title: Admin - task catalog
type: AFK
status: in-progress
iteration: 2
wave: 2
group: W2-A
blocked_by: [T05]
specs: ["002"]
stories: ["002/US3"]
integration: ""
---

# T10: Admin - task catalog

## Goal

An admin creates, edits, archives and restores tasks, with hidden notes for the interviewer. A regular user cannot.

## Scope

- Spec requirements: `002/R3` (validation), `002/R6`, `002/R7`, `002/R10`.
- api: roles guard, `GET|POST /api/tasks`, `PUT|DELETE /api/tasks/:id` with archive and restore, first admin from an environment variable in the seed.
- web: admin panel from artboard "4. Panel admina": active task count, catalog table with search, mode filter and "Pokaż archiwalne", task form with errors next to fields, archive toast with "Cofnij". Admin route open only to admins.

## Out of scope

- Users section and user count (T17). Cache (T21).

## Acceptance criteria

- [ ] `002/A2`: Admin creates (201) and edits (200) a task; invalid data gives 400 with details.
- [ ] `002/A3`: A `USER` gets 403 on every admin task operation.
- [ ] `002/A4`: Archived task is not listed or drawn; restore brings it back.
- [ ] `002/A10`: Seed gives the admin email the `ADMIN` role.
- [ ] `002/A12`: Manual: create, edit, archive with "Cofnij", archived filter; `USER` cannot open the panel.

## Test boundaries

- Endpoints through supertest with real PostgreSQL, logged in as `USER` and as `ADMIN`.
- Task form validation through Vitest.

## Files and hotspots

- `apps/api/src/catalog` (admin controller), `apps/api/src/common` (roles guard), admin page in `apps/web`.

## Handoff

Filled by `/handoff` when the ticket is implemented.
