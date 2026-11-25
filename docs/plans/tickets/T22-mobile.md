---
id: T22
title: Mobile layouts
type: AFK
status: in-review
iteration: 2
wave: 5
group: W5-A
blocked_by: [T09, T13, T19]
specs: ["001", "003", "004", "008"]
stories: ["004/US3"]
integration: ""
---

# T22: Mobile layouts

## Goal

Setup, history, results and the profile work fully on a phone. On a phone the session screen shows the conversation and a read-only board.

## Scope

- Spec requirements: `004/R8` and NFR12 in specs 001, 003 and 008.
- web: layouts from 360 px for login, profile dialog, home tabs, task dialog, quick start, history, details and result; session screen below 768 px with no palette, read-only board and stacked panels, as in `session.css` of the UI design.

## Out of scope

- Board editing on phones (not planned).

## Acceptance criteria

- [x] `001/A14`: Manual: login, registration and profile dialog at 360 px without horizontal scrolling.
- [x] `003/A11`: Manual: task dialog and quick start at 360 px.
- [x] `004/A10`: Manual: at 375 px the board shows elements, has no palette and cannot be edited.
- [x] `008/A9`: Manual: history, details and progress at 360 px.

## Test boundaries

- Manual checks in the browser at 360 px, 375 px and 768 px. A Vitest test for the read-only switch below 768 px.

## Files and hotspots

- Layout classes across `apps/web`. Run when the screens it touches are merged.

## Handoff

- Date: 2026-11-25
- Branch: ticket/T22-mobile
- State: done and verified

### Behaviour
- Below 768 px the board of a live phase is read-only: no palette, no hint, no selection, no editing, no dragging; pan and zoom work. The board header shows "Na telefonie tablica jest tylko do podglądu." (004/R8, 004/US3). A board that is read-only anyway (ended session, phase not active, lost connection) shows no phone note.
- The phone mode follows the screen width live (`matchMedia`): at 768 px and wider the board is editable again.
- Changes made just before the screen becomes narrow are still sent. Only the `readOnly` prop (session state) stops syncing, so T14's `syncRef` flush before a phase change also works on a phone.
- Bug fix (I1 check): the read-only board on the result page and on the details page had height 0 below `sm`. React Flow now fills an `absolute inset-0` box inside the board area, which has `min-h-[24rem]`. The board is 384 px high at 360 px.
- Live session below 768 px: the conversation column (live notes, then the conversation) comes before the board and the requirements list (`max-md:order-first`).
- Home: the 4 tabs fit at 360 px (`px-2` and `flex-auto` below `sm`); before, "Postępy" was cut off inside the scrolling tab list. The header wraps for admins ("Panel admina", initials, "Wyloguj" go to a second line), and the initials button no longer shrinks to an oval.
- Session header: the phase list wraps (`flex-wrap`), for the 3-phase stepper of T14.

### Changed modules
- `apps/web/src/use-media-query.ts` (new): `useMediaQuery(query)` with `useSyncExternalStore`, and `PHONE_QUERY = '(max-width: 767.98px)'` (below Tailwind `md`). Returns false where `matchMedia` is missing.
- `apps/web/src/components/BoardPanel.tsx`: phone read-only mode and phone note; the `readOnly` prop is renamed inside the component to `readOnlyProp`, and `readOnly = readOnlyProp || phone`; syncing uses `readOnlyProp`; React Flow sits in an `absolute inset-0` box (zero-height fix).
- `apps/web/src/pages/SessionPage.tsx`: two class changes only (conversation column order below `md`, wrapping phase list). No logic change.
- `apps/web/src/pages/HomePage.tsx`: class changes for the header and the tabs.
- `apps/web/src/test-helpers.ts`: `stubScreenWidth(width)` stubs `window.matchMedia` for `(max-width: Npx)` queries; `setWidth` fires `change` listeners.
- `docs/architecture.md`: status line mentions the phone mode of the session screen.

### Tests
- `apps/web/src/components/BoardPanel.test.tsx`:
  - `below 768 px is read-only with the phone note, even in a live phase (spec 004/R8)`: the Vitest test for the read-only switch (ticket "Test boundaries"), supports 004/A10.
  - `becomes editable when the screen grows to 768 px`.
  - `still sends a change made just before the screen narrows to a phone`.
  - `shows no phone note on a board that is read-only anyway`.
  - `gives React Flow a box with a fixed height, so the board is not 0 px high in a column layout`: reproduces the I1 bug as far as jsdom allows (jsdom has no layout, so the test checks the box structure, not a measured height). It failed before the fix.

### Verification
- `pnpm --filter web test`: 19 files, 199 tests passed (194 before this ticket).
- `pnpm --filter web typecheck`: no errors. `pnpm --filter web lint`: no errors. `pnpm --filter web build`: built. The api was not changed.
- Manual check in Chromium (Playwright) against the real api (offline), PostgreSQL and Redis, with the scripts `check.mjs` and `seed-sessions.mjs` in the session scratchpad. Sizes: 360x780, 375x812, Pixel 7, iPhone 13 (Chromium), 767, 768x1024 and 1280x900. Screens: login, registration, home tabs (Zadania, Szybki start, Historia, Postępy), task dialog (bottom sheet), quick start, profile dialog, admin panel (header), result page, details page, live session.
  - No page has horizontal scroll at any size (`scrollWidth` equals `clientWidth`).
  - Before the fix at 360 px: result and details `.react-flow` height 0, 7 "parent container" warnings. After: 384 px, 3 nodes shown on both pages.
  - Live session at 360 px, 375 px, Pixel 7 and iPhone 13: 2 nodes shown, no palette, phone note shown, double click opens no editor, no selection bar, a drag does not move the node. At 768 px and 1280 px: palette shown, double click opens the editor, a drag moves the node.
  - The remaining React Flow "parent container" warnings in the logs come only from Playwright full-page screenshots (the viewport is resized for the capture); a run without the screenshot logs none, and the box is 384 px high when the warning fires.
- The claude.ai UI prototype (and its `session.css`) was not reachable. The layouts follow the spec text and product.md "Devices".

### Integration with T14 (2026-11-25)
- Merged `7eb410a` (T14) into this branch: `chore: merge T14 into T22`. Conflicts in `BoardPanel.tsx` (kept T14's `syncRef` and flush, plus `readOnly: readOnlyProp`, the phone mode and the `absolute inset-0` box) and in the status line of `docs/architecture.md` (both described).
- `fix(web): put the phase proposal text above its buttons on phones`: at 360 px the text of the proposal card was squeezed to 5 lines next to the buttons. The text now has `basis-60`, so the buttons wrap below it on phones.
- After the merge: web 20 files, 216 tests passed; web typecheck, lint, build passed; api typecheck and lint passed; api unit tests 24 suites, 214 tests passed.
- Manual at 360 px, Product Decomposition session (phase end moved to now in PostgreSQL and Redis, api restarted): the 3-phase stepper wraps to 2 lines; the proposal card shows the text and both buttons; "Przejdź dalej" moved to "Projekt interfejsu" (check mark on Product sense); "Jeszcze chwilę" hid the card; the read-only UI board shows 2 screens with their blocks (Mapa, Legenda, Przycisk, Tekst) and the labelled edge; no palette, phone note shown; no horizontal scroll. At 768 px the UI palette is shown.

### Open issues
- On a phone the requirements list is below the board, after the conversation. A newly released requirement is easy to miss there. The author may want it above the board or as a badge (product decision).
- Landscape phones wider than 768 px (for example iPhone 13 at 844 px) get the editable board, as spec 004/R8 defines the limit by width.
- The admin panel task and user tables scroll inside their own box at 360 px. The admin panel is not in the ticket scope.
- On a phone, the conversation scrolls its last message into view on load, which can scroll the page down past the header. Not changed here.

### For the next agents
- Use `useMediaQuery(PHONE_QUERY)` from `apps/web/src/use-media-query.ts` for any other phone-only behaviour.
- In tests, use `stubScreenWidth(width)` from `test-helpers.ts` and `vi.unstubAllGlobals()` in `afterEach`.
- Inside `BoardPanel`, `readOnly` means "the user cannot edit now" (session state or phone). Sync decisions must use `readOnlyProp`, not `readOnly`.
- A React Flow board must sit in a box with a definite height. Do not put `.react-flow` directly in a flex item of a column layout.
