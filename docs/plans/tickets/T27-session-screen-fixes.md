---
id: T27
title: Session screens - ended notes text, phone scroll, logout errors, end state header
type: AFK
status: todo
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

- [ ] B1: Test: `LiveNotesPanel` of an ended session with no notes shows "Brak notatek w tej sesji."; a live one shows "Agent nie dodał jeszcze notatek.".
- [ ] B2: Test: on load, the conversation calls scroll on its own list element and not `scrollIntoView` on a message (or calls it with options that do not scroll the page). Manual at 375 px: the header is visible after the session page loads.
- [ ] B3: Test: a REST request still running at logout ends with 401, and no error text appears on the login page.
- [ ] B4: Test: after `session:status` `EVALUATING`, the phase list marks no phase as active.

## Test boundaries

- Vitest and Testing Library with mocked `fetch` and the fake socket.

## Files and hotspots

- `apps/web/src/session/LiveNotesPanel.tsx`, `apps/web/src/pages/SessionPage.tsx`, `apps/web/src/pages/SessionDetailsPage.tsx`, the api helper and the auth context in `apps/web/src`. T26 changes the board files only.

## Handoff

Filled by `/handoff` when the ticket is done.
