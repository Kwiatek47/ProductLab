# 001: Account and login

- Status: `implemented`
- Date: 2026-11-24
- Features from [product.md](../product.md): F1
- Requirements from [requirements.md](../requirements.md): FR1, FR2, NFR7, NFR8, NFR9, NFR10, NFR11, NFR12

## Goal

Only known users can run sessions and see their data. A user controls their profile and can delete all their data.

## Scope

Register, log in, log out, current user, login protection of the API, profile edit, account delete, login rate limit.

## Out of scope

- Password reset. The "Nie pamiętasz hasła?" link in the design is not built.
- OAuth login (iteration 3).
- Admin role management (spec 002).

## User stories

1. US1: As a visitor I want to create an account with email and password so that I can practise interviews.
2. US2: As a user I want to log in and log out so that only I can use my account.
3. US3: As a user I want to stay logged in after a page refresh so that I do not lose my place.
4. US4: As a user I want to change my display name and default conversation language.
5. US5: As a user I want to delete my account with all my data so that nothing about me stays in the app.

## Functional requirements

- R1: Register with email, password and display name. Email is valid and unique without regard to letter case. Password has 8 to 72 characters. Display name has 1 to 40 characters. After registration the user is logged in.
- R2: Passwords are hashed with argon2 (decided 2026-11-24). The plain password is never stored or logged.
- R3: Log in with email and password. A wrong email and a wrong password give the same 401 answer.
- R4: Login creates a login session in Redis and sets the cookie `httpOnly`, `Secure`, `SameSite=Lax`. Only the session id is in the cookie. The login session expires after 7 days without a request. Each authenticated request extends it to 7 days again (decided 2026-11-24). A login with a cookie of an existing login session deletes that login session and creates a new one with a new id.
- R5: Log out deletes the login session in Redis, clears the cookie and closes the open WebSocket connections of that login session. Log out without a valid login session also returns 204.
- R6: `GET /api/auth/me` returns the current user: id, email, display name, role, default language.
- R7: Every endpoint and every WebSocket connection needs a login session, except register, login, logout, `GET /api/modes` and `GET /api/health`. Without one the API returns 401, and the WebSocket connection is refused.
- R8: Profile update changes the display name and the default conversation language (`PL` or `EN`).
- R9: Account delete removes the user and all their sessions, phases, boards, messages, live notes, requirements and evaluations. It ends all their login sessions and any live session, and deletes their Redis entries (login sessions, live session state, cached lists and statistics).
- R10: Login allows 5 attempts per minute per IP address (decided 2026-11-24). The 6th attempt in the same minute gets 429. The IP address is the client address that `web` (nginx) puts in `X-Forwarded-For`. The API trusts only the address added by `web`, not a value the client sends itself.
- R11: New users get the role `USER` and the default language `PL`.
- R12: The only user with the role `ADMIN` cannot delete their account. The API returns 409. First another user must get the `ADMIN` role (decided 2026-11-24).
- R13: After a successful profile save, the home page shows a short success message "Zapisano profil.". After an account delete, the login page shows "Konto zostało usunięte.". Each message is a toast: it hides after about 4 seconds, and the user can close it. Each message shows once: a later visit to the login page, for example with the browser Back button, does not show it again (added 2026-12-20).

## User interface

- Artboard "1. Logowanie": two tabs, Logowanie and Rejestracja. Validation and login errors appear under the field, in Polish. A successful login or registration opens the home page.
- The home page header (artboard "2. Strona główna") shows the user's initials and the "Wyloguj" button.
- Profile: a dialog opened from the initials in the header, with display name, default conversation language and a "Usuń konto" button. The design has no artboard for it; use the same style. Account delete asks for confirmation and says it cannot be undone.
- Every page except login redirects to login when `GET /api/auth/me` returns 401.

## Contracts

### Data model

`User`: id, email (unique, stored in lower case), passwordHash, displayName, role (`USER`, `ADMIN`), defaultLanguage (`PL`, `EN`), createdAt, updatedAt. Deleting a `User` deletes all their `Session` rows and everything below them.

### REST API

As in [api.md](../api.md), "Account": `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`, `PUT /api/users/me`, `DELETE /api/users/me`.

## Edge cases and errors

- Email already taken: 409. Unknown field in a body: 400. Invalid email, or a password shorter than 8 or longer than 72 characters: 400 with `details` per field.
- Too many login attempts: 429 in the common error format. The login form shows the message in Polish.
- Log out without a valid login session: 204. Nothing changes.
- Account delete by the only admin: 409. Nothing is deleted.
- The `Secure` cookie flag needs HTTPS. Browsers accept it on `http://localhost`, so local development works. Every deployed environment must use HTTPS (T03, T23).
- Expired or deleted login session: 401. The web app goes to the login page.
- Account delete while a live session runs: the live session stops, nothing is evaluated, the socket is closed.

## Acceptance criteria

- [ ] A1 (R1, R11): Register with valid data returns 201, sets the login cookie, and `GET /api/auth/me` then returns the user with role `USER` and language `PL`.
- [ ] A2 (R1): Register with an email that exists in another letter case returns 409.
- [ ] A3 (R1): Register with an invalid email, a 7-character password, a 73-character password or an unknown field returns 400 with the error format from api.md and one `details` entry per bad field.
- [ ] A4 (R2): After registration the database holds a hash, not the password. The password does not appear in the logs of the test run.
- [ ] A5 (R3): Login with a wrong password and login with an unknown email return the same 401 body.
- [ ] A6 (R4): The login cookie has `HttpOnly`, `Secure` and `SameSite=Lax`, and the login session exists in Redis. A second login with that cookie gives a new session id, and the old id then returns 401.
- [ ] A7 (R5): After logout `GET /api/auth/me` with the old cookie returns 401, and an open WebSocket connection of that login session is closed. Logout without a cookie returns 204.
- [ ] A8 (R7): A protected endpoint without a cookie returns 401. `GET /api/health` and `GET /api/modes` without a cookie return 200. A WebSocket connection without a cookie is refused.
- [ ] A9 (R8): `PUT /api/users/me` changes display name and default language. A value outside `PL` and `EN` returns 400.
- [ ] A10 (R9): After `DELETE /api/users/me` the database has no rows of that user, Redis has no keys of that user, and the old cookie returns 401.
- [ ] A11 (R10): The 6th login attempt from one IP within one minute returns 429 in the common error format. Attempts with 2 different client addresses from `web` are counted separately. A client that sends its own `X-Forwarded-For` header cannot avoid the limit.
- [ ] A12 (UI): Manual: a wrong password shows the error under the password field in Polish. Registration and login open the home page. "Wyloguj" returns to login.
- [ ] A13 (UI): Manual: the profile dialog changes the display name, and account delete after confirmation ends on the login page.
- [ ] A14 (NFR12): Manual: login, registration and the profile dialog work at 360 px width without horizontal scrolling.
- [ ] A15 (R4): After login the Redis login session has a lifetime of 7 days. An authenticated request made later resets it to 7 days. With a fake clock, a login session with no request for 7 days returns 401.
- [ ] A16 (R12): `DELETE /api/users/me` by the only admin returns 409, and the user still exists. After another user gets the `ADMIN` role, the same request returns 204.
- [ ] A17 (R13): After a profile save, the home page shows the toast "Zapisano profil." (added 2026-12-20).
- [ ] A18 (R13): After an account delete, the login page shows the toast "Konto zostało usunięte.". After Back opens the login page again, the toast does not show (added 2026-12-20).

## Open questions

- None.
