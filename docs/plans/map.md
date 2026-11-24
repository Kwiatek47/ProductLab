# Decision map: iterations 1 and 2

- Date: 2026-11-24
- Written by `/wayfinder`. Decisions were taken with `/grill-with-docs` on 2026-11-24 and recorded in the docs listed below.

## Areas

| Area | Questions | Where the answer lives | Status | Spec |
|---|---|---|---|---|
| Account | Login method, cookie, profile, account delete, rate limit | product.md, api.md | decided; login session lifetime open | 001 |
| Catalog and admin | Task fields, who picks the task, admin powers | product.md (Tasks, Accounts), api.md | decided 2026-11-24: list plus random pick, admin = catalog plus roles | 002 |
| Session setup | Form fields, one active session, draw rule | product.md, requirements.md FR4, FR5 | decided | 003 |
| Boards | Palettes and fields per phase | product.md (Boards) | decided 2026-11-24 from the UI design | 004 |
| Interview flow | Triggers, plan, phase change, time limits | product.md (Time), architecture.md (Agent harness) | decided 2026-11-24: 15 min per phase; ending an empty session by hand open | 005 |
| Voice | Push-to-talk, storage, when the agent speaks aloud | product.md (Voice) | decided; when the agent speaks aloud open | 006 |
| Evaluation | Criteria, score formula, evaluator inputs | product.md (Result, criteria), architecture.md (decision log) | decided 2026-11-24 | 007 |
| History and progress | List, details, delete, statistics | product.md, api.md | decided | 008 |
| AI models | OpenAI and ElevenLabs models | architecture.md (Open technical decisions) | open, ticket T02 | none |
| Deployment | Target, secrets, cost | architecture.md (Open technical decisions) | open, ticket T03 | none |
| Delivery order | What goes into each iteration | product.md (Delivery plan) | decided 2026-11-24: draft split confirmed | none |

## Order

```mermaid
graph LR
  Account --> Catalog["Catalog and admin"] --> Setup["Session setup"] --> Flow["Interview flow"]
  Boards --> Flow
  Flow --> Voice
  Flow --> Evaluation --> History["History and progress"]
  Models["AI models"] --> Voice
  Models --> Evaluation
  Deploy["Deployment"]
```

## Frontier

1. Open questions in specs 001, 005 and 006. The author answers them when reviewing the specs.
2. AI models (T02) and deployment target (T03). They block no tracer-bullet work.
