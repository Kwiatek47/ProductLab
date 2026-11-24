---
id: T20
title: Conversation language and live notes switch
type: AFK
status: in-review
iteration: 2
wave: 3
group: W3-A
blocked_by: [T08, T09]
specs: ["003", "005"]
stories: ["003/US3", "005/US4"]
integration: ""
---

# T20: Conversation language and live notes switch

## Goal

The user chooses Polish or English for the conversation and turns the live notes panel on or off when starting a session.

## Scope

- Spec requirements: UI parts of `003/R6` and `005/R12`; the language reaches the interviewer and the fallback sentence (`005/R8`, `005/R9`).
- web: language choice and live notes switch in the task dialog and in quick start; the session screen hides the notes panel when notes are off.
- api: check that English sessions get English prompts and the English fallback sentence.

## Out of scope

- User interface language: it stays Polish.

## Acceptance criteria

- [x] `003/A10`: Manual: both controls are visible in both forms and reach the created session.
- [x] `005/A17`: Manual: notes panel hidden when notes are off; the conversation follows the chosen language.

## Test boundaries

- Context builder unit test for English; forms through Vitest.

## Files and hotspots

- Home forms and session screen side panel in `apps/web`, prompt texts in `apps/api/src/harness`.

## Handoff

- Date: 2026-11-24
- Branch: ticket/T20-language-notes-switch
- State: done and verified

### Behaviour
- The task dialog and the quick start tab have "Język rozmowy" (polski, angielski) and "Notatki na żywo" with the switch "Pokazuj notatki na żywo". Quick start numbers them "3." and "4." (`003/US3`, UI parts of `003/R6`).
- Both forms start with the user's default language and live notes on. Until the user picks a language, the form follows the default language, also after a change in the profile dialog (`003/R6`).
- Both forms always send `language` and `liveNotes` in `POST /api/sessions` (`003/R1`).
- The session screen hides "Notatki na żywo" when the session has live notes off (done in T08, checked again here) (`005/R12`).
- The interviewer system prompt tells the model to write `say` and the live notes only in the session language, also when the task, the board, the hint or the candidate use another language. Seed tasks and hidden notes are in Polish, so this matters for English sessions (`005/R8`).
- The prompt asks to copy `coveredTopics` exactly as written in the hidden notes, not translated. The plan matches topics by exact text, so a translated topic in an English session would not count (`005/R6`, `005/R8`).
- The English fallback sentence is sent in English sessions (`005/R9`, existing code, now tested end to end).
- `LlmRequest` has a required `language`. The offline interviewer (no `OPENAI_API_KEY`) asks its fixed question in the session language. Before, it was always Polish.

### Changed modules
- `apps/web/src/home/SessionOptions.tsx` (new): the language radio group and the live notes switch, shared by both forms.
- `apps/web/src/home/use-session-options.ts` (new): form state; the language follows the default until the user picks one.
- `apps/web/src/home/TaskDialog.tsx`, `QuickStartTab.tsx`: the controls and the two fields in the create request. `TaskListTab.tsx`, `pages/HomePage.tsx`: pass `user.defaultLanguage` down.
- `apps/api/src/harness/context-builder.ts`: language rule, `coveredTopics` copy rule, `language` in the request.
- `apps/api/src/llm/llm.client.ts`: `LlmRequest.language`. `llm.module.ts`: offline question per language.
- `docs/architecture.md`: status line and the offline interviewer line.

### Tests
- `003/A10`: `apps/web/src/pages/HomePage.test.tsx` "shows the language with the user's default language chosen, and live notes on (spec 003/R6)" and "creates the session with the chosen language and live notes off (spec 003/A10)". `apps/web/src/home/TaskDialog.test.tsx`: the same two tests for the dialog. `apps/web/src/App.test.tsx` "quick start follows the default language saved in the profile (spec 003/R6)". The existing body checks now include `language: 'PL', liveNotes: true`.
- `005/A17` (API part): `apps/api/test/session-language.e2e-spec.ts` "gives an English session English prompts, no notes when they are off, and the English fallback sentence" and "gives a Polish session Polish prompts, notes when they are on, and the Polish fallback sentence". The session is created through `POST /api/sessions` with the form values and run over socket.io-client.
- Context builder unit tests in `apps/api/src/harness/context-builder.spec.ts`, block "session language (spec 005/R8, T20)": English and Polish language rule, `language` in the request, `coveredTopics` copy rule.
- `apps/api/src/llm/llm.module.spec.ts` "asks the offline question in the language of the request (spec 005, A17)".

### Verification
- `pnpm --filter api test`: 126 of 126 passed (18 suites). `pnpm --filter api typecheck`: exit 0. `pnpm --filter api lint`: exit 0. `pnpm --filter api prisma:check`: "No difference detected." No schema change.
- `pnpm --filter api test:e2e` with `DATABASE_URL=.../productlab_t20` and `REDIS_URL=redis://localhost:6379/15`: 195 of 195 passed (18 suites). Run again after the review fixes with the same result.
- `pnpm --filter web test`: 136 of 136 passed (14 files). `pnpm --filter web typecheck`: exit 0. `pnpm --filter web lint`: exit 0. `pnpm --filter web build`: built.
- Mutation checks: an always-Polish fallback made the English e2e test fail. A language state that does not follow the profile made the App test fail.
- Manual `003/A10` and `005/A17`: Playwright against `node dist/main.js` on port 3020 (no `OPENAI_API_KEY`, so the offline interviewer) and Vite on port 5120. A new user (default PL) saw in quick start "3. Język rozmowy" with "polski" chosen and "4. Notatki na żywo" on. I chose "angielski" and switched notes off. The create response had `language: "EN"`, `liveNotes: false`. The session header showed "język angielski", there was no "Notatki na żywo" panel, and the agent question was the English offline sentence. After a user message the next agent message was English too. The task dialog showed both controls with "polski" and notes on, and created a session with `language: "PL"`, `liveNotes: true`. That session showed the "Notatki na żywo" panel and the Polish offline question. At 360 px the task dialog and quick start had no horizontal scroll (`scrollWidth` 360).
- The UI prototype on claude.ai was not reachable. The controls follow the spec text for artboard "2. Strona główna", not the artboard. The author should compare them.
- `/code-review` (medium) found 3 nits. Fixed: `LlmRequest.language` is now required, so a new purpose (T12) cannot fall back to Polish without a compile error; the e2e fallback test no longer depends on a shared queue of canned replies. Not fixed: `llm.client.ts` imports the `Language` type from the generated Prisma client, like `interviewer.ts` and the sessions code already do.

### Open issues
- No real OpenAI call was made (T02 is deferred). Whether a real model keeps English when the task and the hint are in Polish, and copies Polish topics exactly, is not tested. T24 should check it.
- The summary line of both forms still shows only mode, level and time. The spec does not say if it should name the language. The author may want it.
- Released requirements are shown in "Nowe wymagania" in the task language (Polish), also in an English session. The agent says them in English. The spec does not say how to translate tasks; tasks have one text.
- The live notes are written in the session language, so an English session shows English notes in the Polish UI panel. This follows "the conversation follows the chosen language". The author should confirm.

### For the next agents
- T12 (evaluation): `LlmRequest` now needs `language`. Pass the session language. The evaluator prompt should say in which language to write the justifications, strengths and things to improve.
- T14: the language rule is in the system prompt of `buildInterviewerRequest`, before the phase lines. New phase definitions need nothing extra.
- T15: no change in `harness.service.ts`, `realtime.gateway.ts`, `sessions.service.ts` or `SessionPage.tsx`.
- Web: `SessionOptions` and `useSessionOptions(defaultLanguage)` in `apps/web/src/home/` can be reused by any other session form.
