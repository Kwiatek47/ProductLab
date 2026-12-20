---
name: tdd
description: Applies the ProductLab test-driven development rules - RED, GREEN, REFACTOR one behaviour at a time, through public interfaces, with the project's test tools (Jest in apps/api, Vitest in apps/web) and fakes for OpenAI, ElevenLabs and the clock. Use while implementing any ticket or bug fix.
---

# tdd

## The cycle

1. **RED.** Write one test for the next behaviour from the ticket. Run it. It must fail for the right reason (not a syntax or import error).
2. **GREEN.** Write the least code that makes it pass. Run the test.
3. **REFACTOR.** Clean the code and the test while all tests pass. Run them again.
4. Take the next behaviour. Do not write several tests ahead.

## What to test through

Test behaviour through the public interface, not private functions or framework internals.

| Part | Interface | Tool |
|---|---|---|
| REST endpoint | HTTP request to the Nest app | Jest + supertest (part of the NestJS scaffold) |
| WebSocket event | `socket.io-client` against the running Nest app | Jest |
| Harness (board translator, interview plan, session queue) | Exported functions and classes | Jest, pure unit tests, no database |
| Domain service with data | Service method with real PostgreSQL and Redis | Jest integration test, databases from `docker compose` |
| Web screen | What the user sees and clicks | Vitest + React Testing Library (jsdom) |

A new test library needs the author's approval (`docs/architecture.md`, "Stack").

## Fakes

- `LlmClient`, `SpeechToText` and `TextToSpeech` are interfaces. Tests use fakes that return fixed answers. Never call real OpenAI or ElevenLabs in tests.
- Time: inject a clock or use fake timers. Never sleep in a test.
- Randomness (task choice, planned requirements): inject the random source and fix it in tests.
- Do not fake PostgreSQL or Redis in integration tests. Use the real ones.

## Rules

- One test checks one behaviour. Its name says the behaviour, for example `returns 404 for a session of another user`.
- Each acceptance criterion of the ticket has at least one test, unless it is a manual step. Name the test in the handoff.
- A bug fix starts with a test that reproduces the bug.
- Harness code (board translator, interview plan) keeps at least 80% coverage (NFR15). Check it with `pnpm --filter api test --coverage`, the same command CI runs. The thresholds are in `coverageThreshold` in `apps/api/jest.config.js`. Jest fails when a file is below them.
- No `any`, no skipped tests, no `.only` in committed code.
