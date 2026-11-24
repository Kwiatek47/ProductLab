---
id: T19
title: Profile edit and account delete
type: AFK
status: in-progress
iteration: 2
wave: 2
group: W2-A
blocked_by: [T05]
specs: ["001"]
stories: ["001/US4", "001/US5"]
integration: ""
---

# T19: Profile edit and account delete

## Goal

The user changes their display name and default language, and deletes their account with all their data.

## Scope

- Spec requirements: `001/R8`, `001/R9`.
- api: `PUT /api/users/me`, `DELETE /api/users/me` with cascade delete, ending login sessions and any live session.
- web: profile dialog from the initials in the home header, account delete with confirmation.

## Out of scope

- Phone layout check (T22).

## Acceptance criteria

- [ ] `001/A9`: `PUT /api/users/me` changes name and language; other language gives 400.
- [ ] `001/A10`: After delete, no rows and no Redis keys of the user remain, and the old cookie gives 401.
- [ ] `001/A16`: The only admin gets 409 on account delete.
- [ ] `001/A13`: Manual: profile dialog changes the name; delete after confirmation ends on login.

## Test boundaries

- Endpoints through supertest with real PostgreSQL and Redis. The delete test creates a session with messages first and counts rows in every table after.

## Files and hotspots

- `apps/api/src/users`, home header in `apps/web`.
- Every model added later (T08, T12) must keep the cascade from `User` and `Session`. The delete test catches a missing cascade once those tickets merge.

## Handoff

Filled by `/handoff` when the ticket is implemented.
