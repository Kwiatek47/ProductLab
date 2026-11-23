---
paths:
  - "apps/web/**"
---

# Frontend (`apps/web`)

- Build the whiteboard only with React Flow. Do not add another diagram or canvas library.
- Write styles only with Tailwind CSS. Do not add CSS-in-JS or a component library without the author's approval.
- Never put API keys in frontend code or in its environment variables. Everything in the bundle is public.
- `web` talks only to `api`. It never connects to PostgreSQL or Redis.
- Types for data exchanged with `api` (HTTP responses, WebSocket events) must match `docs/api.md` and the specs in `docs/specs/`.
