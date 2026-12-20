---
name: to-spec
description: Writes or updates one feature spec in docs/specs/ from decisions already recorded in the docs and the UI design. Use when a decision area is settled and its feature needs a spec, or when the author asks for a spec. (Stage 02 of the delivery workflow.)
argument-hint: "[feature, for example 001-auth or 'session history']"
---

# to-spec

Write one feature spec. A spec says WHAT to build and how to check it. It contains no code.

Follow [docs/specs/README.md](../../../docs/specs/README.md). It wins over this skill when they differ.

## Steps

1. Read `docs/product.md`, `docs/architecture.md`, `docs/requirements.md`, `docs/api.md`, `docs/specs/README.md`, `docs/plans/map.md` and the specs this feature touches.
2. Pick the file: an existing spec for this feature, or `docs/specs/NNN-short-name.md` with the next free number, copied from `docs/specs/_template.md`.
3. Fill the template:
   - **Features**: the F ids from `product.md` and the FR/NFR ids from `requirements.md`.
   - **User stories**: numbered `US1`, `US2`. Other files cite them as `NNN/US1`.
   - **Functional requirements**: numbered `R1`, `R2`. One behaviour per requirement.
   - **User interface**: the screens and states from the UI design, by artboard name. Write the behaviour, not the pixels.
   - **Contracts**: start from `docs/api.md`. If the spec adds or changes an endpoint or event, change `docs/api.md` in the same edit.
   - **Edge cases and errors**: every error path with its HTTP code or WebSocket error code.
   - **Acceptance criteria**: numbered `A1`, `A2`. Each names the requirement it checks and is checkable by a test or a concrete manual step.
   - **Open questions**: every question the docs do not answer. Do not guess.
4. Set `Status: draft`. Only the author changes it to `approved`.
5. Add or update the row in the spec list in `docs/specs/README.md`.
6. Check the spec against the rules below. Fix what fails.
7. In the chat, list the open questions. If there are none, ask the author to review and approve the spec.

## Rules

- Plain English, short sentences, the project's own terms (Glossary in `product.md`).
- No requirement without an acceptance criterion. No acceptance criterion without a requirement.
- Do not decide open product or technical decisions. Put them under Open questions and suggest `/grill-with-docs`.
- A decision that affects the whole project goes to `product.md` or `architecture.md`, not only to the spec.
- Keep a spec under about 250 lines. Split a larger feature into two specs.
