---
name: handoff
description: Writes the handoff for a ticket into the Handoff section of its file in docs/plans/tickets/, so the coordinator and the next agents can continue without this conversation. Use at the end of /implement, or when a session stops in the middle of a ticket.
argument-hint: "[ticket id]"
---

# handoff

Write the handoff into the `## Handoff` section of `docs/plans/tickets/TNN-*.md`, where `TNN` is the ticket id. Replace an older handoff of the same ticket; keep a short "Earlier attempts" line if the work was restarted.

Find the ticket id:

1. The skill argument is `$ARGUMENTS`. If it is not empty, it is the id, for example `T05`. Write into `docs/plans/tickets/$ARGUMENTS-*.md`.
2. Otherwise take `TNN` from the current branch name `ticket/TNN-short-name` (`git branch --show-current`).
3. If both fail, or no file `docs/plans/tickets/TNN-*.md` exists, ask the user for the id. Do not guess.

## Content

```markdown
## Handoff

- Date: YYYY-MM-DD
- Branch: ticket/TNN-short-name
- State: done and verified | stopped at <step>

### Behaviour
What a user or a test can now do. One line per behaviour, with the spec id (`005/R3`).

### Changed modules
Folders and main files, one line each, with the reason.

### Tests
New or changed test files, and which acceptance criterion each covers.

### Verification
Commands run and their result: tests (passed/total), typecheck, lint. Manual steps and what you saw.

### Open issues
Anything not done, unclear or out of scope. Who must decide.

### For the next agents
Interfaces, events, schema fields or helpers that dependent tickets will use. Traps you found.
```

## Rules

- Facts only. Every claim in Verification comes from a command you ran in this session.
- Plain English, short sentences.
- Do not change other sections of the ticket, except ticking acceptance criteria you proved.
