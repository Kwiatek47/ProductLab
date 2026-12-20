---
name: retro
description: Runs a retrospective after a wave, an iteration or /spec-review - what worked, what did not, and concrete proposals to improve the workflow, skills and rules. Proposals only; it edits no instruction files. Use when the author asks for a retro or after a spec review. (Stage 06 of the delivery workflow.)
argument-hint: "[wave, iteration, or period]"
---

# retro

## Inputs

1. `docs/plans/execution-plan.md` and the handoffs of the tickets in `$ARGUMENTS`.
2. The latest `/spec-review` report, if there is one in this conversation.
3. The commits of the period: `git log --oneline --since=<period start>`, for example `--since=2026-11-24`. Count the subjects that start with `fix` and with `Revert`. Name the branches that are still not merged (`git branch --no-merged main`).
4. Corrections the author gave during the period, if they are in this conversation.

## Report

Write in the chat, plain English, short sentences:

1. **Facts.** Tickets done, tickets that went back for fixes, failed integrations, HITL waits, gaps found by review. Numbers, not adjectives.
2. **What worked.** At most 5 points, each with the evidence.
3. **What did not work.** At most 5 points, each with the evidence and the cost (time, rework).
4. **Proposals.** Each proposal names the file it would change (a skill, a rule in `.claude/rules/`, `CLAUDE.md`, a doc, the ticket template), the exact change, and the problem it solves. Mark the proposals that repeat an earlier author correction: `CLAUDE.md` says such a correction becomes a rule.

## Rules

- Do not edit `CLAUDE.md`, `.claude/rules/`, `.claude/settings.json` or any skill. The author decides and applies proposals.
- No blame. Describe the process, not the agent.
- If the author accepts a proposal, apply it in a separate change only after they ask.
