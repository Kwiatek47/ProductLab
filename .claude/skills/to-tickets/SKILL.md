---
name: to-tickets
description: Splits specs into vertical-slice tickets with acceptance criteria and dependencies, then builds the dependency graph (Mermaid DAG), implementation waves, parallel groups and the execution plan in docs/plans/. Use after specs exist, or when a review finds gaps that need new tickets. (Stage 03 of the delivery workflow.)
argument-hint: "[spec numbers, or 'all']"
---

# to-tickets

Turn specs into small tickets that each deliver one observable behaviour through every layer it needs. Then plan the order of work.

## Files

| File | Content |
|---|---|
| `docs/plans/tickets/TNN-short-name.md` | One ticket. Format: [ticket-template.md](ticket-template.md). |
| `docs/plans/execution-plan.md` | Dependency graph, waves, parallel groups, integration points, ticket table, longest chain. |
| [dag.mjs](dag.mjs) | Checks the graph and generates the table and the Mermaid graph from the ticket headers. |

Run the script from the repository root:

| Command | What it does |
|---|---|
| `node .claude/skills/to-tickets/dag.mjs check` | Unique ids, known dependencies, no cycles, waves and groups after their dependencies, specs exist. Exit code 1 on error. |
| `node .claude/skills/to-tickets/dag.mjs report` | Status of each ticket, ready list, longest chain, tickets that unblock the most. The default command. |
| `node .claude/skills/to-tickets/dag.mjs ready` | Ids of the tickets an agent can start now, one per line. |
| `node .claude/skills/to-tickets/dag.mjs sync` | Rewrites the generated blocks (graph and table) in `execution-plan.md`. |
| `node .claude/skills/to-tickets/dag.mjs table` | Prints the ticket table. Changes no file. |
| `node .claude/skills/to-tickets/dag.mjs mermaid` | Prints the Mermaid graph. Changes no file. |

Every command runs `check` first and stops with exit code 1 on an error. Tests of the script: `node --test .claude/skills/to-tickets/dag.test.mjs`.

## Steps

1. Read the specs in `$ARGUMENTS`, `docs/architecture.md`, `docs/api.md`, the existing tickets and `docs/plans/execution-plan.md`.
2. **Slice vertically.** Each ticket covers every layer one behaviour needs: Prisma model and migration, domain module, REST or WebSocket entry, web screen, tests. Never make a ticket "all database" or "all frontend".
3. **Start with a tracer bullet.** The first slice is the smallest path through web, api, PostgreSQL, Redis, WebSocket and the LLM client. It proves the architecture and the test boundaries. Later tickets widen it.
4. **Foundation only as needed.** Wave 0 holds only what the tracer bullet needs to start. Do not build infrastructure early.
5. **Write each ticket** from the template. Cite spec requirements (`005/R3`), user stories (`005/US2`) and acceptance criteria (`005/A4`). Every acceptance criterion of every spec in scope belongs to exactly one ticket.
6. **Set dependencies.** Add `blocked_by` only when the ticket needs the result of the other ticket: its code, its schema or its decision. Never add one for ordering taste. The script computes `blocks`.
7. **Mark the type.** `HITL` when a human must act: a decision, an API key, a manual trial, an approval. Everything else is `AFK`.
8. **Set waves and groups.** Wave 0 is foundation, wave 1 is the tracer bullet, the last wave is system verification. A group (`W2-A`) is a set of tickets in one wave that can run at the same time without touching the same files. A ticket never comes in an earlier wave than its dependency. Inside one wave, a dependency must sit in an earlier group (`W1-A` before `W1-B`).
9. **Name file hotspots.** Tickets in one group that touch the same module (the session gateway, the harness context, the Prisma schema) go to different groups, or the plan says how to integrate them one after another.
10. Run `check`. Fix every error. Run `sync`. Write the prose parts of `execution-plan.md`: waves, groups, AFK and HITL lists, integration points, longest chain, the tickets that unblock the most.
11. Present to the author: the ticket list, the Mermaid graph, the order, the parallel groups, AFK tickets, HITL tickets and integration points. Agree the strategy before any implementation.

## Rules

- No invented tickets. Every ticket comes from a spec requirement, a foundation need of the tracer bullet, or an open decision that blocks code.
- A ticket fits one agent session: about 1 day of work, about 15 files at most. Split larger ones.
- A ticket must be testable on its own once its dependencies are done.
- A ticket whose spec is not `approved` (or `implemented`) stays blocked. The script shows such a ticket as `Blocked` and leaves it out of `ready`. `check` does not fail on it.
- Statuses in the header: `todo`, `in-progress`, `in-review`, `done`. The script shows `Ready`, `Blocked` and `HITL` from them.
