---
name: spec-review
description: Verifies the integrated system against all specs - user stories, acceptance criteria, contracts, tests and full user flows - and turns every gap into a new ticket. Use after /implement-spec finishes, before an iteration is called done, or when the author asks to check the system against the specs. (Stage 05 of the delivery workflow.)
argument-hint: "[spec numbers, or empty for all]"
---

# spec-review

Check the code on `main` against the specs. For bugs in a single diff use `/code-review` instead; this skill checks the whole system.

## Scope

- The skill argument is `$ARGUMENTS`: spec numbers, for example `005 007`. Review only those specs.
- If it is empty, review every spec in `docs/specs/` with status `approved` or `implemented`. Skip `draft` specs and name them in the report.

## Steps

1. Run `node .claude/skills/to-tickets/dag.mjs report`. List the `AFK` tickets of the specs in scope that are not `done`, with their status. Show the list to the author and ask whether to review now or wait until they are done. Name the `HITL` tickets that are not done in the report.
2. Run the full test suite, typecheck and lint for both apps (commands in `CLAUDE.md`). Then start the databases with `docker compose up -d postgres redis` and run the `api` integration tests (`DATABASE_URL=postgresql://productlab:productlab@localhost:5432/productlab REDIS_URL=redis://localhost:6379 pnpm --filter api test:e2e`). Keep the output.
3. For each spec in scope, build a table with one row per acceptance criterion:

   | Criterion | Requirement | Evidence | Result |
   |---|---|---|---|
   | `005/A3` | `005/R2` | test name, or manual step and what you saw | pass / fail / missing |

   Evidence is a test that exists and passes, or a manual step you ran now. A ticked box in a ticket is not evidence.
4. Check that every user story of every spec is covered by at least one passing criterion.
5. Compare the code with `docs/api.md`: every endpoint, event, payload and HTTP code. Compare the modules and rules with `docs/architecture.md`.
6. Run the full flows in the real app (`/run` skill or the browser), on desktop and at phone width:
   - register, log in, start a session, work on the board, talk, end, see the result, see the history;
   - a multi-phase session with a phase change and a new requirement;
   - admin: create, edit and archive a task, change a role;
   - refresh during a session; time limit end; abandoned session; failed evaluation and retry.
7. Check the non-functional requirements that can be measured now (NFR1, NFR2, NFR12, NFR14, NFR15, NFR17). Say which ones you could not measure.
8. Write the report in the chat: summary, the tables, failures with steps to reproduce.
9. For each gap, write a new ticket with `/to-tickets`. Do not fix code in this skill.
10. If every criterion of a spec passes, propose to the author to set it to `implemented`. Only the author changes the status.
11. Suggest `/retro`.
