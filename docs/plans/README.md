# Implementation plans

The plan says HOW to build the features from the specs in [../specs/](../specs/README.md). It has three parts.

| File | Content | Written by |
|---|---|---|
| [map.md](map.md) | Decision areas, what is decided and what is open. | `/wayfinder` |
| [execution-plan.md](execution-plan.md) | Dependency graph, waves, parallel groups, integration points, ticket table, longest chain. | `/to-tickets` |
| `tickets/TNN-short-name.md` | One vertical slice: goal, scope, acceptance criteria, test boundaries, handoff. | `/to-tickets`, then `/handoff` |

## Rules

- A ticket cites the spec requirements and acceptance criteria it covers. Every acceptance criterion belongs to exactly one ticket.
- A ticket stays blocked until every spec it cites has status `approved`.
- Ticket status lives in the ticket header: `todo`, `in-progress`, `in-review`, `done`. When `/implement-spec` starts a ticket, it commits `in-progress` on `main` before the agent starts. `in-review` is part of the ticket commit. `done` is committed after the merge.
- Generated parts of `execution-plan.md` (graph and table) come from `node .claude/skills/to-tickets/dag.mjs sync`. Do not edit them by hand.
- `node .claude/skills/to-tickets/dag.mjs check` must pass after every change to a ticket header.
