---
id: T11
title: Login rate limit
type: AFK
status: in-progress
iteration: 2
wave: 2
group: W2-A
blocked_by: [T04]
specs: ["001"]
stories: ["001/US2"]
integration: ""
---

# T11: Login rate limit

## Goal

Login allows 5 attempts per minute per IP address. More attempts get 429, which protects accounts against password guessing.

## Scope

- Spec requirements: `001/R10`.
- api: a counter per IP in Redis with a 60 s expiry on `POST /api/auth/login`, 429 in the common error format.
- Client IP: nginx in `web` uses `$proxy_add_x_forwarded_for`, which appends the real client address to any `X-Forwarded-For` value the client sent. The API must take the last address in the header (Express `trust proxy` set to 1), never the first. Prefer a small Redis counter over a new library; a new library needs the author's approval.
- web: the login form shows the 429 message in Polish.

## Out of scope

- Rate limits on other endpoints.

## Acceptance criteria

- [ ] `001/A11`: The 6th login attempt from one IP within one minute returns 429.

## Test boundaries

- Through supertest with real Redis.

## Files and hotspots

- `apps/api/src/auth`.

## Handoff

Filled by `/handoff` when the ticket is implemented.
