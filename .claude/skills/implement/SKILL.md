---
name: implement
description: Implements exactly one ticket from docs/plans/tickets/ with TDD, verification, review and handoff. Use when asked to implement a ticket (for example "implement T05"), or when /implement-spec briefs an agent with a ticket.
argument-hint: "[ticket id, for example T05]"
---

# implement

Build one ticket, from understanding to handoff. The ticket and the specs are the source of truth. You do not need any earlier conversation.

## Preconditions

Stop and report if one fails:

- `node .claude/skills/to-tickets/dag.mjs report` shows the ticket as `Ready` or `In Progress`.
- Every spec in the ticket header has status `approved` (CLAUDE.md, "How to work", rule 1).
- The ticket is `AFK`. A `HITL` ticket needs the author.

If the ticket header says `status: todo`, set it to `status: in-progress` before Step 1.

## Step 1: Understand

1. Read the ticket, the spec sections it cites, `docs/api.md` and the rules in `.claude/rules/` for the apps you will touch.
2. Read the handoff sections of the finished dependencies.
3. Read the existing code you will change. Reuse what exists.
4. If the ticket and the spec disagree, the spec wins. If something is unclear, write it in the handoff as an open issue and choose the smallest behaviour that meets the acceptance criteria.

## Step 2: Implement with TDD

Follow `/tdd`: one behaviour at a time, RED, GREEN, REFACTOR, tests through the public interfaces named in "Test boundaries".

- Work on branch `ticket/TNN-short-name` (in your worktree if you have one).
- Keep to the ticket scope. Note out-of-scope findings in the handoff.
- If you change a contract, change `docs/api.md` in the same commit. If the code starts to differ from `docs/architecture.md`, fix the document.

## Step 3: Verify

1. Run the tests, typecheck and lint for every changed app with the commands in `CLAUDE.md`. Keep the output.
   - If `apps/api` changed and `/implement-spec` started you, do not run `test:e2e`. Agents in parallel share one PostgreSQL and one Redis, so their integration tests break each other. Say in the report that the coordinator runs them after the merge.
   - If `apps/api` changed and no coordinator started you, run its integration tests. Start the databases with `docker compose up -d postgres redis`. Apply the migrations with `DATABASE_URL=postgresql://productlab:productlab@localhost:5432/productlab pnpm --filter api prisma:deploy`, then run `DATABASE_URL=postgresql://productlab:productlab@localhost:5432/productlab REDIS_URL=redis://localhost:6379 pnpm --filter api test:e2e`.
2. Tick each acceptance criterion in the ticket only with evidence: a named test or a manual step you ran.
3. For screens, open the app and use the screen (`/run` skill or the browser). Compare it with the artboards named in the ticket.

## Step 4: Review

1. Review your diff against the ticket, the spec, `CLAUDE.md` and `.claude/rules/`. Run `/code-review` on the diff if it is available.
2. Fix real findings, then repeat Step 3.

## Step 5: Handoff

Run `/handoff TNN`.

## Step 6: Integration

1. Set `status: in-review` in the ticket header, so the status change is part of the commit.
2. Commit on the ticket branch. Messages follow Conventional Commits, for example `feat(api): add session gateway`. Do not add AI attribution lines.
3. Do not merge, push or open a pull request unless the author or the coordinator asks. The coordinator (`/implement-spec`) integrates.
4. Report: branch name, acceptance criteria met, verification output summary, open issues.
