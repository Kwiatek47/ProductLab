---
id: T17
title: Admin - user roles
type: AFK
status: in-progress
iteration: 2
wave: 3
group: W3-A
blocked_by: [T10]
specs: ["002"]
stories: ["002/US4"]
integration: ""
---

# T17: Admin - user roles

## Goal

An admin sees the users and changes the role of another user. No admin can remove their own admin role.

## Scope

- Spec requirements: `002/R8`.
- api: `GET /api/users` and `PUT /api/users/:id/role` for admins.
- web: users section of the admin panel with role switch, own switch disabled, and the user count in the panel header.

## Out of scope

- Admin view of sessions (dropped by the author).

## Acceptance criteria

- [ ] `002/A8`: Admin changes another user's role (200); own role gives 409; `USER` gets 403.
- [ ] `002/A13`: Manual: role change in the users section; own switch disabled.

## Test boundaries

- Endpoints through supertest with real PostgreSQL.

## Files and hotspots

- `apps/api/src/users`, admin page in `apps/web`.

## Handoff

Filled by `/handoff` when the ticket is implemented.
