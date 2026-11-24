---
id: T11
title: Login rate limit
type: AFK
status: in-review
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

- [x] `001/A11`: The 6th login attempt from one IP within one minute returns 429.

## Test boundaries

- Through supertest with real Redis.

## Files and hotspots

- `apps/api/src/auth`.

## Handoff

- Date: 2026-11-24
- Branch: ticket/T11-login-rate-limit
- State: done and verified

### Behaviour
- `POST /api/auth/login` allows 5 attempts per minute per client IP. The 6th attempt within 60 seconds returns 429 with `{ statusCode: 429, error: "Too Many Requests", message: "Too many login attempts" }` and sets no cookie (`001/R10`, `001/A11`).
- The minute is a sliding window: an attempt is refused when the same IP made 5 allowed attempts in the last 60 seconds. A refused attempt is not stored. Successful logins and bodies that fail validation count too.
- The client IP is the last address in `X-Forwarded-For` (Express `trust proxy` set to 1). nginx in `web` appends the real client address with `$proxy_add_x_forwarded_for`, so a value the client sends itself is ignored (`001/R10`). `apps/web/nginx.conf` already does this; it was not changed.
- web: on 429 the login form shows "Za dużo prób logowania. Spróbuj ponownie za minutę." (spec 001, "Edge cases and errors").
- Docker: `api` publishes port 3000 only on `127.0.0.1`, so a client cannot reach `api` directly and forge `X-Forwarded-For`.

### Changed modules
- `apps/api/src/auth/login-rate-limit.store.ts`: `LoginRateLimitStore.tryAttempt(ip)`. One Redis sorted set per IP (`login-attempts:<ip>`), scores from the injected `Clock`, a Lua script checks and records in one step, `PEXPIRE` 60 s. No new library.
- `apps/api/src/auth/login-rate-limit.guard.ts`: `LoginRateLimitGuard` on the login route. Guards run before the validation pipe.
- `apps/api/src/auth/auth.controller.ts`, `auth.module.ts`: guard on `login`, store registered.
- `apps/api/src/app.setup.ts`: `trust proxy` set to 1.
- `apps/web/src/pages/LoginPage.tsx`: Polish 429 message in the form alert.
- `docker-compose.yml`: api port bound to `127.0.0.1`.
- `docs/api.md` ("Account"): limit rules, 429 message, client IP rule. `docs/architecture.md`: Redis role "Login rate limit", Docker note on the api port.

### Tests
- `apps/api/test/login-rate-limit.e2e-spec.ts` (supertest, real Redis, fake clock). The test sends the header that nginx builds.
  - A11: "returns 429 in the common error format on the 6th attempt from one IP within one minute" (the 6th attempt uses the correct password).
  - A11: "counts attempts of 2 client addresses from web separately".
  - A11: "does not let a client avoid the limit with its own X-Forwarded-For header".
  - "counts attempts with an invalid body", "lets only 5 of 10 parallel attempts from one IP through", "allows one more attempt when the oldest attempt of the last minute becomes one minute old".
- `apps/api/test/test-app.ts`: new helper `uniqueClientIp()`. `apps/api/test/auth.e2e-spec.ts`: the `login` helper sends a unique `X-Forwarded-For`, so the account tests do not hit the limit.
- `apps/web/src/pages/LoginPage.test.tsx`: "shows a Polish message when there are too many login attempts".

### Verification
- `pnpm --filter api test`: 7 of 7 passed (2 suites). `pnpm --filter api typecheck`: no errors. `pnpm --filter api lint`: no problems.
- `pnpm --filter api test:e2e` with `DATABASE_URL=.../productlab_t11` and `REDIS_URL=redis://localhost:6379/11`: 34 of 34 passed (4 suites). The full suite also passed twice in a row within one minute.
- `pnpm --filter web test`: 15 of 15 passed (2 files). `pnpm --filter web typecheck`: no errors. `pnpm --filter web lint`: no problems. `pnpm --filter web build`: built.
- Mutation checks: `trust proxy` set to `true` (first address) made the forged header test fail. Removing the window cleanup from the Lua script made the window test fail.
- Manual, built api (`node dist/main.js`) and curl: 6 bodies of invalid JSON gave 400 and were not counted, the next attempt gave 401. 5 attempts with `X-Forwarded-For: spoof, 10.250.250.2` gave 401, the 6th with a different first address gave 429.
- Manual, Playwright against the built api and the Vite dev server at 360 px: 5 wrong passwords showed "Nieprawidłowy e-mail lub hasło." under the password field, the 6th showed "Za dużo prób logowania. Spróbuj ponownie za minutę." No horizontal scroll.
- nginx and Docker do not run in this container. The nginx behaviour is checked by reading `apps/web/nginx.conf` and by the integration tests that send the same header. `docker-compose.yml` was checked only as YAML.

### Open issues
- `trust proxy` is 1 hop. If the deployment (T03, T23) puts a load balancer or TLS proxy in front of `web`, nginx sees the proxy address, and all users share one limit. Then nginx needs `real_ip` settings or `trust proxy` must change. The author decides this with the deployment target.
- The ticket text says "a counter per IP with a 60 s expiry". The code uses a sorted set with a 60 s sliding window instead. A simple counter that starts at the first attempt allows up to 8 attempts within a few seconds around the window end, which breaks "6th attempt within one minute". It also could not use the fake clock.
- When Redis is down, login returns 500. Login sessions also need Redis, so login cannot work anyway. Not changed.
- The UI prototype was not reachable from this container. The 429 message uses the same red form alert as other form errors.

### For the next agents
- Any e2e test that calls `POST /api/auth/login` more than 5 times per minute must send `X-Forwarded-For: <uniqueClientIp()>` (from `apps/api/test/test-app.ts`). Otherwise tests fail when suites run in parallel or twice within a minute.
- Use `request.ip` for the client IP in the api. It is already the address that nginx added.
- `LoginRateLimitStore` is not exported from `AuthModule`. Another endpoint limit should get its own key prefix.
