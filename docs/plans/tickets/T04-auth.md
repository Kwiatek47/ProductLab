---
id: T04
title: Account - register, log in, log out
type: AFK
status: in-review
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

- [x] `001/A1`: Register returns 201 with cookie; `me` returns role `USER`, language `PL`.
- [x] `001/A2`: Email taken in another letter case returns 409.
- [x] `001/A3`: Invalid input returns 400 with `details` per field.
- [x] `001/A4`: Only a hash is stored; no password in logs.
- [x] `001/A5`: Wrong password and unknown email give the same 401.
- [x] `001/A6`: Cookie flags and Redis login session.
- [x] `001/A7`: Logout makes the old cookie return 401.
- [x] `001/A8`: Protected endpoint without cookie returns 401; WebSocket without cookie is refused.
- [x] `001/A12`: Manual: login errors in Polish under the field; login, registration and logout flows.
- [x] `001/A15`: Login session lives 7 days and each authenticated request extends it; after 7 days without a request, 401.

## Test boundaries

- REST through supertest with real PostgreSQL and Redis.
- WebSocket refusal through `socket.io-client` against a minimal gateway.
- Login form behaviour through Vitest.

## Files and hotspots

- `apps/api/prisma/schema.prisma` (first model), `apps/api/src/auth`, `apps/api/src/users`, `apps/api/src/common` (guards, filters, validation).
- `apps/web/src` routing and app shell. Later tickets build on the shell.

## Handoff

- Date: 2026-11-24
- Branch: ticket/T04-auth
- State: done and verified

### Behaviour
- A visitor registers with email, password and display name and is logged in. The new user has role `USER` and language `PL` (`001/R1`, `001/R11`).
- The email is stored in lower case. An email taken in another letter case gives 409 (`001/R1`).
- Passwords are stored only as argon2id hashes (`001/R2`).
- Login with a wrong email or a wrong password gives the same 401 (`001/R3`).
- Login sessions live in Redis under `login-session:<id>`. The cookie `productlab_session` holds only the id and is `HttpOnly`, `Secure`, `SameSite=Lax`. Each authenticated request extends the session and the cookie to 7 days. Login or register with the cookie of an existing session replaces that session (`001/R4`).
- Logout deletes the login session, clears the cookie and closes the open sockets of that session. Logout without a session gives 204 (`001/R5`).
- `GET /api/auth/me` returns `{ id, email, displayName, role, defaultLanguage }` (`001/R6`).
- Every REST endpoint needs a login session unless it has `@Public()`. Public now: register, login, logout, health. A Socket.IO handshake without a valid session is refused with `data: { code: "UNAUTHORIZED" }` (`001/R7`).
- All REST errors use the common format. A 400 has one `details` entry per bad field. Unknown fields are rejected.
- web: login page with tabs Logowanie and Rejestracja, Polish errors under the fields, redirect to `/login` on 401, home page placeholder with initials and "Wyloguj".

### Changed modules
- `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/20261124135901_add_user`: `User` model, enums `Role` and `Language`.
- `apps/api/src/common`: `Clock` (injectable, `SystemClock` by default), `HttpExceptionFilter` (common error format), `createValidationPipe` (whitelist, unknown fields rejected, `details`).
- `apps/api/src/users`: `UsersService` (create, find by email or id), `PublicUser`, `toPublicUser`.
- `apps/api/src/auth`: controller, service, DTOs, `LoginSessionStore` (Redis), login cookie helpers, global `AuthGuard`, `@Public()`, `@CurrentAuth()`, `LoginSessionEvents`.
- `apps/api/src/realtime`: minimal `RealtimeGateway` (handshake login check, closes sockets on logout).
- `apps/api/src/health/health.controller.ts`: marked `@Public()`.
- `apps/api/src/app.setup.ts`: global validation pipe and error filter.
- `apps/api/package.json`: `@node-rs/argon2`, `class-validator`, `class-transformer`, `@nestjs/websockets`, `@nestjs/platform-socket.io`, `socket.io`; dev: `socket.io-client`.
- `apps/web/src/api.ts`: REST client, `ApiError`, `onUnauthorized`.
- `apps/web/src/App.tsx`, `pages/LoginPage.tsx`, `pages/HomePage.tsx`, `initials.ts`: app shell and screens.
- `docs/api.md`: login cookie, bodies, error messages, WebSocket refusal. `docs/architecture.md`: status line.

### Tests
- `apps/api/test/auth.e2e-spec.ts` (supertest, real PostgreSQL and Redis):
  - A1: "returns 201 with the login cookie, and me returns role USER and language PL".
  - A2: "returns 409 when the email exists in another letter case".
  - A3: "returns 400 with one details entry for ..." (invalid email, 7 and 73 character password, empty, 41 character and blank display name, unknown field) and "returns one details entry per bad field".
  - A4: "stores only an argon2 hash and never writes the password to the logs" (captures stdout and stderr).
  - A5: "returns the same 401 body for a wrong password and an unknown email".
  - A6: "sets the cookie with HttpOnly, Secure and SameSite=Lax and stores the login session in Redis", "replaces the login session when the request has the cookie of an existing one".
  - A7: "deletes the login session, so the old cookie returns 401", "returns 204 without a cookie".
  - A8 (REST): "return 401 in the common error format without a cookie", "return 401 with a cookie of an unknown login session", "GET /api/health works without a cookie".
  - A15: "lives 7 days after login, and an authenticated request resets it to 7 days", "returns 401 after 7 days without a request" (fake clock), "stays valid when each request comes less than 7 days after the last one".
- `apps/api/test/realtime.e2e-spec.ts` (socket.io-client): A8 "refuses a connection without a cookie", "refuses a connection with a cookie of an unknown login session"; A7 "closes the open connections of a login session after logout"; "accepts a connection with a valid login cookie".
- `apps/api/src/auth/login-cookie.spec.ts`: cookie parsing and flags (unit).
- `apps/web/src/App.test.tsx`: login page on 401, home page with initials, "Wyloguj" returns to login, login opens home, 503 and no network show the server error.
- `apps/web/src/pages/LoginPage.test.tsx`: wrong password error under the password field (A12), field checks before sending, 409 under email, API `details` in Polish, register and login send the right body.

### Verification
- `pnpm --filter api test`: 7 of 7 passed (2 suites).
- `pnpm --filter api test:e2e` with `DATABASE_URL=.../productlab_t04` and `REDIS_URL=redis://localhost:6379/4`: 28 of 28 passed (3 suites).
- `pnpm --filter api typecheck`: no errors. `pnpm --filter api lint`: no problems. `pnpm --filter api prisma:check`: "No difference detected."
- `pnpm --filter web test`: 14 of 14 passed (2 files). `pnpm --filter web typecheck`: no errors. `pnpm --filter web lint`: no problems. `pnpm --filter web build`: built.
- Mutation checks: removing case folding, unknown field rejection, the fake clock expiry check or the session replacement each made the matching test fail.
- Manual (A12), Playwright against `node dist/main.js` and the Vite dev server (no Docker in this container): `/` without login goes to `/login`. Registration with bad values shows 3 Polish errors under the fields. Registration opens `/` with initials "AN". The cookie is `httpOnly`, `secure`, `sameSite=Lax`, and `document.cookie` is empty. After a reload the user is still logged in. "Wyloguj" returns to `/login`. A wrong password shows "Nieprawidłowy e-mail lub hasło." under the password field. Login opens `/`. At 360 px the login page has no horizontal scroll. The api log has no password.
- The UI prototype on claude.ai was not reachable from the container. The login page follows the spec's description of artboard "1. Logowanie", not the artboard itself. The author should compare them.

### Open issues
- Library choice for the author: `@node-rs/argon2` (prebuilt binaries, no install script; argon2 was decided), `class-validator` and `class-transformer` (the standard NestJS validation pipe). Socket.IO packages are in the stack.
- web has no router library (not in the stack table). `App.tsx` switches between the login page and the home page and sets `/login` or `/` with `history.replaceState`. T05 and T09 need real routes. The author should decide on a router (for example React Router) or accept a small own router.
- The `Secure` cookie flag means a phone that opens the app over plain HTTP on a LAN address (`http://192.168.x.x:8080`) cannot log in. Safari also drops it on `http://localhost`. This matters for the T22 phone check. The spec accepts it ("Every deployed environment must use HTTPS").
- If the logout request fails because of the network, the web app still shows the login page while the server session stays valid. Small; not fixed.
- Express sends `x-powered-by: Express`. Not in scope.
- Account delete (T19) must end all login sessions of a user. The store has no index from user to sessions yet. T19 can add a Redis set `user-login-sessions:<userId>` or scan `login-session:*`.

### For the next agents
- Mark public endpoints with `@Public()` from `apps/api/src/auth/auth.decorators.ts`. `GET /api/modes` (T05 or T09) must get it (`001/R7`).
- Read the current user with `@CurrentAuth() auth: Authenticated` (`auth.user` is `PublicUser` with `role`, `auth.loginSessionId`). Import `Authenticated` with `import type` in controllers, or TypeScript fails with TS1272 (`isolatedModules` plus `emitDecoratorMetadata`).
- WebSocket (T05): extend `apps/api/src/realtime/realtime.gateway.ts`. After the handshake, `socket.data.auth` holds `Authenticated`. `AuthService.authenticate(cookieHeader)` is the shared helper for REST and WebSocket.
- Time: inject `Clock` from `apps/api/src/common/clock.ts`. Tests replace it with `FakeClock` through `createTestApp(clock)` in `apps/api/test/test-app.ts`.
- Errors: throw Nest HTTP exceptions; `HttpExceptionFilter` makes the common format. For a 400 with fields, pass `{ message, details: [{ field, message }] }`.
- web: use `api` and `ApiError` from `apps/web/src/api.ts`. Any 401 calls the `onUnauthorized` listeners and `App` shows the login page. Tests stub fetch with `stubFetch` from `apps/web/src/test-helpers.ts`.
- `@testing-library/user-event` is not installed (a new test library needs approval). Web tests use `fireEvent`.
- In this cloud container Jest prints no per-test lines; use `--json --outputFile` to see test names.
