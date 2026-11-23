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
| `docs/specs/`, `docs/plans/` | Specs and implementation plans. | On demand. |

## How to add a skill

Current skills:

| Skill | Role |
|---|---|
| `/grill-me` | An interview in rounds that turns a loose idea into decisions. Writes no files. Only the user can start it. |

Add the next skill when the same procedure repeats for the third time. Examples: adding a NestJS module, adding a Prisma migration, adding a React Flow node type.

1. Create `.claude/skills/<name>/SKILL.md`. The folder name is the skill name.
2. Write the frontmatter and the instructions:

   ```markdown
   ---
   description: What the skill does and when to use it. Claude picks the skill based on this text.
   ---

   Steps of the procedure, in the imperative.
   ```

3. For a procedure with side effects (deploy, migration on a shared database), add `disable-model-invocation: true`. Then only the user can start the skill.
4. Keep `SKILL.md` under 500 lines. Put longer material in separate files in the same folder and link them from `SKILL.md`.
5. Check with `/skills` that the skill is visible.

Do not put loose files directly in `.claude/skills/`. The documentation describes only the "one folder per skill" layout.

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
