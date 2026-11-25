---
id: T27
title: Session screens - ended notes text, phone scroll, logout errors, end state header
type: AFK
status: in-review
iteration: 2
wave: 7
group: W7-A
blocked_by: []
specs: ["001", "005", "008"]
stories: ["005/US4", "008/US2"]
integration: ""
---

# T27: Session screens - ended notes text, phone scroll, logout errors, end state header

Gap ticket from T25 (I1 findings on 2026-11-25 and the T12, T19, T22 handoffs). Bug fixes: no new spec.

## Goal

The session and details screens show correct texts and states after the session ends, keep the header visible on a phone, and a fast logout shows no error.

## Scope

1. Details page and end states: the empty live notes panel of an ended session says "Brak notatek w tej sesji." instead of "Agent nie dodał jeszcze notatek." (that text stays for a live session).
2. Phone (below 768 px): when the conversation loads, it scrolls only inside its own list. The page itself does not scroll, so the header stays visible.
3. Logout: requests that are still running when the user logs out are aborted or their 401 is ignored. The user sees the login page and no error toast or message.
4. End states (3.2 to 3.5): the phase list shows the last phase as done, not active, after `session:status` ends the session.

## Out of scope

- Server changes.
- The reaction of the session screen to `io server disconnect` (T19 handoff). It is a separate behaviour.

## Acceptance criteria

- [x] B1: Test: `LiveNotesPanel` of an ended session with no notes shows "Brak notatek w tej sesji."; a live one shows "Agent nie dodał jeszcze notatek.".
- [x] B2: Test: on load, the conversation calls scroll on its own list element and not `scrollIntoView` on a message (or calls it with options that do not scroll the page). Manual at 375 px: the header is visible after the session page loads.
- [x] B3: Test: a REST request still running at logout ends with 401, and no error text appears on the login page.
- [x] B4: Test: after `session:status` `EVALUATING`, the phase list marks no phase as active.

## Test boundaries

- Vitest and Testing Library with mocked `fetch` and the fake socket.

## Files and hotspots

- `apps/web/src/session/LiveNotesPanel.tsx`, `apps/web/src/pages/SessionPage.tsx`, `apps/web/src/pages/SessionDetailsPage.tsx`, the api helper and the auth context in `apps/web/src`. T26 changes the board files only.

## Handoff

- Date: 2026-11-25
- Branch: ticket/T27-session-screen-fixes
- State: done and verified (manual phone check partly; see Verification)

### Behaviour
- The live notes panel of an ended session with no notes says "Brak notatek w tej sesji.". A live session still says "Agent nie dodał jeszcze notatek." (`008/US2`, details page).
- `session:status` with an end status (`EVALUATING`, `COMPLETED`, `EVALUATION_FAILED`, `ABANDONED`) marks the active phase as done. The header phase list then has no active phase and shows the check mark on the last phase (3.2 to 3.5, `005/US4`).
- The conversation scrolls to the last message by scrolling only its own message list (`scrollTo` on the list). It no longer calls `scrollIntoView`, which also scrolled the page and hid the header on a phone.
- Logout aborts every REST request that is still running. An answer that arrives for an aborted request is ignored, so a late 401 does not show an error and does not log out a new login.
- A successful account delete aborts the running requests in the same way. A failed delete (for example 409 for the only admin) keeps them.

### Changed modules
- `apps/web/src/session/LiveNotesPanel.tsx`: new optional prop `ended` for the empty text.
- `apps/web/src/pages/SessionDetailsPage.tsx`: passes `ended` when the session is not `CREATED` or `IN_PROGRESS`.
- `apps/web/src/pages/SessionPage.tsx`: `withStatus` for `session:status`; the conversation keeps a ref to the message list and scrolls it; the empty end marker item is gone.
- `apps/web/src/api.ts`: every request gets an `AbortController` and is kept in a set while it runs; `api.logout` aborts the set when the logout request ends (also when it fails, because the app shows the login page anyway); `api.deleteAccount` aborts it only after a successful delete.

### Tests
- B1: `src/session/LiveNotesPanel.test.tsx` "says that an ended session has no notes" (and the old "says that there are no notes yet"); `src/pages/SessionDetailsPage.test.tsx` "says that an ended session without live notes has no notes" and "says that a live session has no notes yet".
- B2: `src/pages/SessionPage.test.tsx` "scrolls only the message list to the last message, not the page".
- B3: `src/App.test.tsx` "aborts the requests still running at logout, so a late 401 does not log out the next login" and "shows the login page without an error when a request still running at logout ends with 401".
- B3 follow-up (account delete): `src/App.test.tsx` "aborts the requests still running at account delete, so a late 401 does not log out the next login". It failed before the fix (the request was not aborted).
- B4: `src/pages/SessionPage.test.tsx` "marks no phase as active after session:status ends the session".
- RED first: each new test failed before its fix, except "shows the login page without an error when a request still running at logout ends with 401". That one passed on the old code: the home page unmounts on the 401, so no error text was visible. The real defect I could reproduce is the late 401 after a new login, which sent the user back to the login page; the abort test failed on the old code for that reason and for the missing abort.

### Verification
- `pnpm --filter web test`: 20 files, 236 of 236 tests passed.
- Flaky test: in about 64 full runs on this branch, the test "\"Wróć\" deletes the session only while it is CREATED and goes home" (`SessionPage.test.tsx`) failed 2 times. Both failures were close together, while other agents were running on the same machine. The next 40 runs in a row all passed. On the base commit c364abb, 15 runs all passed. I could not capture the failing assertion. The test does not log out or delete an account, so the abort code does not run in it.
- `pnpm --filter web typecheck`: no errors.
- `pnpm --filter web lint`: no errors.
- Manual, 375x812 in the browser pane, Vite on port 5127 against the running local api: an in-progress session with 3 messages opened with `window.scrollY` 0 and the header at the top. The message list did not overflow, so this does not prove the long-conversation case; the unit test covers the call. The session belonged to another agent's test user, so I did not send messages, end the session or log out.
- Not checked manually: logout with running requests, and the end state header in a real session.

### Open issues
- The flaky "Wróć" test above. Not reproduced; watch it in CI.
- `withStatus` does not set `endedAt` on the phase, because `session:status` carries no time. A reload gets the server value.

### For the next agents
- `LiveNotesPanel` takes `ended?: boolean`.
- Requests in `api.ts` now pass `signal` to `fetch`. A fetch stub in a test sees `init.signal`. An aborted request rejects with an `AbortError`, not an `ApiError`.
