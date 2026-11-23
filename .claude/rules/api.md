---
paths:
  - "apps/api/**"
---

# Backend (`apps/api`)

- One domain is one NestJS module, for example `auth`, `sessions`, `tasks`.
- Access the database only through Prisma. Change the schema only with a new Prisma migration. Never edit an existing migration.
- Call OpenAI and ElevenLabs only from a dedicated module, one per provider. Other code never imports their SDKs. This lets tests replace the provider.
- Tests never call the real OpenAI or ElevenLabs APIs. Use mocks.
- Validate the input of every HTTP endpoint and every WebSocket event.
- Read keys and passwords only from environment variables. Add every new variable to `.env.example` without a value.
- Never log API keys, passwords or full voice recordings.
- Endpoints, events and HTTP codes must match `docs/api.md`. If you change a contract, update `docs/api.md` in the same change.
