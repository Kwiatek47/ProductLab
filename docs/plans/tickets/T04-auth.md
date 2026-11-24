---
id: T04
title: Account - register, log in, log out
type: AFK
status: in-progress
iteration: 1
wave: 1
group: W1-A
blocked_by: [T01]
specs: ["001"]
stories: ["001/US1", "001/US2", "001/US3"]
integration: ""
---

# T04: Account - register, log in, log out

## Goal

A visitor registers or logs in on the login page and reaches a protected home page. The first half of the tracer bullet: web, REST, PostgreSQL, Redis and the login cookie work together.

## Scope

- Spec requirements: `001/R1` to `001/R7`, `001/R11`.
- Prisma: `User` model and its migration.
- api: `auth` and `users` modules, password hashing, login sessions in Redis, the cookie, a global guard with a "public" marker, one error format, input validation that rejects unknown fields. A helper that reads the login session from the cookie for the WebSocket handshake (used by T05).
- web: login page from artboard "1. Logowanie" (both tabs, errors under fields in Polish), redirect to login on 401, home page placeholder with the header (initials, "Wyloguj").

## Out of scope

- Profile edit and account delete (T19). Login rate limit (T11). Phone layout check (T22).

## Acceptance criteria

- [ ] `001/A1`: Register returns 201 with cookie; `me` returns role `USER`, language `PL`.
- [ ] `001/A2`: Email taken in another letter case returns 409.
- [ ] `001/A3`: Invalid input returns 400 with `details` per field.
- [ ] `001/A4`: Only a hash is stored; no password in logs.
- [ ] `001/A5`: Wrong password and unknown email give the same 401.
- [ ] `001/A6`: Cookie flags and Redis login session.
- [ ] `001/A7`: Logout makes the old cookie return 401.
- [ ] `001/A8`: Protected endpoint without cookie returns 401; WebSocket without cookie is refused.
- [ ] `001/A12`: Manual: login errors in Polish under the field; login, registration and logout flows.
- [ ] `001/A15`: Login session lives 7 days and each authenticated request extends it; after 7 days without a request, 401.

## Test boundaries

- REST through supertest with real PostgreSQL and Redis.
- WebSocket refusal through `socket.io-client` against a minimal gateway.
- Login form behaviour through Vitest.

## Files and hotspots

- `apps/api/prisma/schema.prisma` (first model), `apps/api/src/auth`, `apps/api/src/users`, `apps/api/src/common` (guards, filters, validation).
- `apps/web/src` routing and app shell. Later tickets build on the shell.

## Handoff

Filled by `/handoff` when the ticket is implemented.
