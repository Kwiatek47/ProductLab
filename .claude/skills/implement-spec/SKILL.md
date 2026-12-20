---
name: implement-spec
description: Stage 04 of the delivery workflow. Coordinates the implementation of all tickets in docs/plans/execution-plan.md - picks ready tickets, runs one agent per ticket (in parallel when possible), integrates verified work and unblocks the next tickets. Run only when the user types /implement-spec.
disable-model-invocation: true
argument-hint: "[wave, ticket ids, or empty for everything ready]"
---

# implement-spec

You are the coordinator. You do not write feature code yourself. Each ticket is built by one agent that runs `/implement`. You pick tickets, brief agents, check their work, integrate it and keep the plan current.

Script: `node .claude/skills/to-tickets/dag.mjs` (`check`, `report`, `ready`, `sync`).

## Before the first ticket

1. Run `dag.mjs check` and `dag.mjs report`. Stop on errors.
2. Read `docs/plans/execution-plan.md`: waves, groups, hotspots, integration points.
3. List HITL tickets that block ready work. Ask the author to do them. Do not do a HITL step for the author (API keys, decisions, manual trials, approvals).
4. Ask the author once per run: may verified ticket branches be merged into `main` locally? Pushing always needs a separate yes.

## Loop

1. **Pick.** Take the ids from `dag.mjs ready`, limited to `$ARGUMENTS` if given. Prefer iteration 1 tickets, then tickets that unblock the most (`report`).
2. **Check hotspots.** Two tickets that change the same files (Prisma schema, session gateway, harness context builder, shared types) do not run at the same time unless the plan says how to merge them. Start the others.
3. **Brief.** For each ticket, set `status: in-progress` in its header on `main` and commit it (`docs(plans): start TNN`) before you start the agent. An uncommitted status change makes the later merge of the ticket branch fail. Then start one agent with the Agent tool, `isolation: "worktree"`. Run independent agents in one message so they work in parallel. The brief contains:
   - "Run the `/implement` skill for ticket `TNN`. Read `.claude/skills/implement/SKILL.md` first."
   - the ticket path, the spec paths and requirement ids it covers,
   - the handoff sections of its finished dependencies,
   - the branch name `ticket/TNN-short-name`,
   - "Do not merge, do not push, do not change other tickets, do not run `test:e2e`."
   An agent must not need this conversation to do the work.
4. **Receive.** When an agent reports, read its handoff in the ticket file and its diff. A ticket is not done because the agent stopped writing code.
5. **Verify.** In the ticket worktree run the tests, typecheck and lint for each changed app (commands in `CLAUDE.md`). Check every acceptance criterion in the ticket: a passing test or a manual step you ran. Failures go back to the same agent (SendMessage) with the exact output.
6. **Integrate.** With the author's yes from the start of the run, merge the ticket branch into `main`. Then run the full test suite, typecheck and lint on `main`. If `apps/api` changed, apply the migrations with `DATABASE_URL=... pnpm --filter api prisma:deploy`, then run the `api` integration tests on `main` (command in `CLAUDE.md`). Run them for one ticket at a time, never while another ticket's integration tests run: they share one database.
   - Prisma migration conflict: keep the migrations already on `main`, regenerate the ticket's migration on top, run the tests again.
   - Contract change: `docs/api.md` must match the code on `main`.
7. **Update.** Set `status: done` in the ticket header. Run `dag.mjs sync` and commit the plan update (`docs(plans): mark TNN done`). Show the author the new Mermaid graph.
8. Repeat from step 1 until nothing is ready. Then report: done tickets, blocked tickets with the reason, HITL tickets waiting for the author.

## Integration points

A ticket with an `integration` field closes an integration point. After merging it, run the full user flow of that point in the real app (`/run` skill or the browser) and record the result in the plan. Do not start tickets of the next wave that depend on it until the flow works.

## One agent only

If the environment cannot run several agents, run the same loop one ticket at a time in this session: `/implement` for the ticket, then steps 4 to 7.

## Finish

When every ticket is done, run `/spec-review`.
