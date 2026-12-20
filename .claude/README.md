# Claude Code configuration

This file is for people. Claude Code does not load it automatically.

The rules below were checked against the official documentation (code.claude.com/docs) on 2026-11-23.

## What lives where

| Path | Role | When it loads |
|---|---|---|
| `CLAUDE.md` (root) | Project context and working rules. | Every session. |
| `docs/product.md`, `docs/architecture.md` | Product and architecture. Imported from `CLAUDE.md` with the `@path` syntax. | Every session. |
| `docs/api.md` | REST and WebSocket contracts. | On demand. |
| `.claude/rules/*.md` | Rules for parts of the repository. The `paths` field in the frontmatter sets the scope. | When Claude reads or edits a matching file. A rule without `paths` loads in every session. |
| `.claude/skills/<name>/SKILL.md` | Skills: repeatable procedures started with `/name` or by Claude. | The description loads in every session, the content when the skill runs. |
| `.claude/settings.json` | Shared project permissions. Currently blocks reading `.env` and `.env.local` files. | Every session. |
| `.claude/settings.local.json` | Private settings. The file is in `.gitignore`. | Every session. |
| `CLAUDE.local.md` | Private context notes. The file is in `.gitignore`. | Every session. |
| `docs/specs/`, `docs/plans/` | Specs, the execution plan, tickets and the decision map. | On demand. |

## How to add a skill

Current skills:

| Skill | Stage | Role | Who starts it |
|---|---|---|---|
| `/grill-me` | | An interview in rounds that turns a loose idea into decisions. Writes no files. Based on the grill-me page on aihero.dev. | User only |
| `/wayfinder` | 00 | Map of decision areas for a large effort. Writes `docs/plans/map.md`. | User or Claude |
| `/grill-with-docs` | 01 | Interview about one area, checked against docs and code. Records decisions in the docs. | User only |
| `/to-spec` | 02 | One feature spec in `docs/specs/`. | User or Claude |
| `/to-tickets` | 03 | Vertical-slice tickets, dependency graph, waves and execution plan in `docs/plans/`. Includes `dag.mjs`. | User or Claude |
| `/implement-spec` | 04 | Coordinator: runs one agent per ready ticket, verifies, integrates, unblocks the next tickets. | User only |
| `/implement` | 04 | One ticket: understand, TDD, verify, review, handoff, commit. | User or Claude |
| `/tdd` | 04 | RED, GREEN, REFACTOR rules with the project's test tools and fakes. | User or Claude |
| `/handoff` | 04 | Handoff section in the ticket file. | User or Claude |
| `/spec-review` | 05 | Checks the integrated system against all specs. Gaps become tickets. Named so it does not clash with the built-in `/code-review`. | User or Claude |
| `/retro` | 06 | Retrospective. Proposals only, edits no instruction files. | User or Claude |

## Delivery workflow

```mermaid
graph LR
  W["00 /wayfinder"] --> G["01 /grill-with-docs"] --> S["02 /to-spec"] --> T["03 /to-tickets"]
  T --> P["Execution plan: DAG, waves, groups"] --> I["04 /implement-spec"]
  I -- one agent per ticket --> J["/implement + /tdd + /handoff"] --> I
  I --> R["05 /spec-review"] --> X["06 /retro"]
  R -- gaps --> T
```

- `/implement-spec` manages the whole plan: order, dependencies, parallel agents, integration.
- `/implement` builds one ticket. An agent with only the ticket and the specs can do it.
- The author approves each spec and the execution plan before implementation starts.
- Ticket status lives in the ticket header. `node .claude/skills/to-tickets/dag.mjs report` shows what is ready.

Add the next skill when the same procedure repeats for the third time. Examples: adding a NestJS module, adding a Prisma migration, adding a React Flow node type.

1. Create `.claude/skills/<name>/SKILL.md`. The folder name is the skill name.
2. Write the frontmatter and the instructions:

   ```markdown
   ---
   name: <folder-name>
   description: What the skill does and when to use it. Claude picks the skill based on this text.
   ---

   Steps of the procedure, in the imperative.
   ```

   Write the description in the third person (Writes..., Checks...). Say what the skill does and when to use it.

3. For a procedure with side effects (deploy, migration on a shared database), add `disable-model-invocation: true`. Then only the user can start the skill.
4. Keep `SKILL.md` under 500 lines. Put longer material in separate files in the same folder and link them from `SKILL.md`.
5. Check with `/skills` that the skill is visible.

Do not put loose files directly in `.claude/skills/`. The documentation describes only the "one folder per skill" layout.

## How to test a skill

Some skills have `evals/evals.json` (the format of the anthropics skill-creator): `implement`, `to-tickets` and `spec-review`. `trigger_evals` lists queries with `should_trigger`. For a trigger check, run each query in a fresh session from the repository root, for example `claude -p "implement T30" --output-format stream-json --verbose --max-turns 1 | grep -c '"skill":"implement"'`. The check passes when every `should_trigger: true` query calls the skill (count above 0) and no `should_trigger: false` query calls it. `evals` lists realistic tasks: run the `prompt` in a fresh session in a throwaway worktree, then run each `command` assertion and compare its exit code with `expected_exit_code`; a person checks each `output` assertion against the final message. `dag.mjs` has its own tests: `node --test .claude/skills/to-tickets/dag.test.mjs`.

## How to add a rule

Create `.claude/rules/<name>.md`:

```markdown
---
paths:
  - "apps/api/src/sessions/**"
---

- Rule text.
```

## Maintenance rules

- Keep `CLAUDE.md` under 200 lines.
- Write a rule with no exceptions as a `deny` rule in `settings.json` or as a hook. Text in `CLAUDE.md` is only guidance.
- Start a new session for each new task. Write a spec in one session and implement it in the next one.
