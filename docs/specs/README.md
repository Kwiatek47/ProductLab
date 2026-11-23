# Specs

Every feature has a spec before implementation. A spec says WHAT to build and how to check that it works. An implementation plan says HOW to build it and lives in [../plans/](../plans/).

## Rules

1. One feature, one file: `docs/specs/NNN-short-name.md`. `NNN` is the next number, starting at `001`. The name is lowercase with hyphens. Example: `001-auth.md`.
2. A new file starts as a copy of [_template.md](_template.md).
3. The implementation plan has the same number and name: `docs/plans/NNN-short-name.md`.
4. Every acceptance criterion must be checkable by a test or by a concrete manual step.
5. A spec contains no code. It may contain contracts: endpoints, WebSocket events, data models. Start from [../api.md](../api.md). If the spec changes a contract, update `api.md` in the same change.
6. Unanswered questions go to the "Open questions" section. Implementation does not start while that section has items.
7. A decision that affects the whole project also goes to [../product.md](../product.md) or [../architecture.md](../architecture.md).

## Statuses

| Status | Meaning |
|---|---|
| `draft` | Being written. Do not implement. |
| `approved` | Approved by the project author. Can be planned and implemented. |
| `implemented` | The code meets all acceptance criteria. |

Only the project author changes the status to `approved`.

## Order of work

1. Spec (`draft`), questions to the author, approval (`approved`).
2. Implementation plan in `docs/plans/`.
3. Implementation in small steps, with tests.
4. Check of every acceptance criterion. Status change to `implemented`.

## Spec list

| No. | Feature | Status |
|---|---|---|
| | | |
