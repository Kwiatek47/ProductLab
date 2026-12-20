# Audyt względem kryteriów oceny

Data: 20.12.2026. Gałąź: `chore/defense-readiness`.

Metoda: każde kryterium z tabeli punktacji sprawdził jeden agent w kodzie (plik i linia), a drugi agent próbował obalić każdy dowód i każdą lukę. Stan "po" potwierdziły testy i przejście aplikacji w przeglądarce (sekcja "Weryfikacja").

Statusy: SPEŁNIONE, CZĘŚCIOWO, BRAK. Priorytety poprawek: P0 konieczne do zaliczenia, P1 wyraźnie podnosi ocenę, P2 dodatkowe.

## Frontend (30 pkt)

| Kryterium | Przed | Po | Dowód | Poprawka (priorytet) |
|---|---|---|---|---|
| Czytelny układ strony (2) | SPEŁNIONE | SPEŁNIONE | `apps/web/src/pages/HomePage.tsx` (nagłówek, 4 zakładki, wyśrodkowana kolumna), `SessionPage.tsx` (tablica i wymagania po lewej, notatki i rozmowa po prawej) | Zrzuty ekranu w `screenshots/` (P1, zrobione) |
| Spójna kolorystyka i design (2) | SPEŁNIONE | SPEŁNIONE | Tailwind: neutralny slate, główny indigo, czerwony dla błędów i usuwania; ten sam wzór kart i przycisków | Brak tokenów `@theme`, drobne różnice w klasach przycisków (P2, nie zrobione) |
| Łatwa nawigacja (2) | SPEŁNIONE | SPEŁNIONE | `apps/web/src/App.tsx` (trasy React Router, przekierowania), zakładki z `aria-selected`, stepper faz, linki powrotu; testy `App.test.tsx` | Zakładka w URL, strona 404 (P2, autor nie wybrał) |
| Wyświetlanie na telefonach (3) | SPEŁNIONE | SPEŁNIONE | `index.html` (viewport), 66 klas `sm:`, `use-media-query.ts`, tablica tylko do podglądu poniżej 768 px (`BoardPanel.tsx`), testy w `BoardPanel.test.tsx` | Zrzuty 375 px (P1, zrobione) |
| Wyświetlanie na tabletach i desktopach (3) | SPEŁNIONE | SPEŁNIONE | Dwie kolumny od 1024 px (`SessionPage.tsx`), tabele z przewijaniem w panelu admina | Zrzuty 768 i 1280 px (P1, zrobione) |
| Obsługa formularzy (2) | SPEŁNIONE | SPEŁNIONE | 6 formularzy: logowanie, rejestracja, profil, sesja, szybki start, zadanie admina; blokada przycisku w trakcie wysyłki | "Anuluj" w formularzu zadania zablokowane w trakcie zapisu (P2, zrobione) |
| Aktualizacje bez przeładowania (2) | SPEŁNIONE | SPEŁNIONE | Socket.IO: `message:new`, `observation:new`, `requirement:new`, `session:status`, `phase:proposed`; historia odświeża się co 10 s w czasie oceny | |
| Informacje zwrotne: błędy, potwierdzenia (2) | CZĘŚCIOWO | SPEŁNIONE | Przed: komunikaty błędów i okna potwierdzeń, ale tylko 1 komunikat sukcesu. Po: `apps/web/src/components/Toast.tsx` i komunikaty po zapisie profilu, zapisie zadania, zmianie roli, usunięciu sesji i konta; specyfikacje 001/R13, 002/R11-R12, 008/R7 | Komunikaty sukcesu (P1, zrobione, decyzja autora 20.12.2026) |
| Poprawne wyświetlanie danych z serwera (3) | SPEŁNIONE | SPEŁNIONE | Stany ładowania, błędu i pustej listy w zakładkach; wynik z ocenami kryteriów; wykres postępów w SVG | |
| Aktualizacja widoku po zmianach danych (3) | SPEŁNIONE | SPEŁNIONE | Zdarzenia WebSocket, odświeżanie listy po zmianach w panelu admina, licznik zadań | Postępy odświeżane przy otwarciu zakładki (P2, autor nie wybrał) |
| Sprawdzanie formatu danych (3) | SPEŁNIONE | SPEŁNIONE | `LoginPage.tsx` (email, hasło 8-72 znaki, imię 1-40), `admin/task-validation.ts`; te same reguły na serwerze w DTO | |
| Komunikaty błędów walidacji (3) | SPEŁNIONE | SPEŁNIONE | Komunikat przy polu, `aria-invalid`, `aria-describedby`, czerwona ramka; błędy 400 z serwera mapowane na pola | |

## Backend (30 pkt)

| Kryterium | Przed | Po | Dowód | Poprawka (priorytet) |
|---|---|---|---|---|
| Główne funkcjonalności (3) | SPEŁNIONE | SPEŁNIONE | Moduły `auth`, `catalog`, `sessions`, `harness`, `evaluation`, `progress`; testy e2e w `apps/api/test/` | |
| Przypadki brzegowe (3) | SPEŁNIONE | SPEŁNIONE | Jedna aktywna sesja (409, blokada `FOR UPDATE`), ostatni admin (409), zadanie archiwalne, pusta sesja = `ABANDONED`, ponowna ocena, limity czasu wywołań AI | |
| GET, POST, PUT, DELETE (3) | SPEŁNIONE | SPEŁNIONE | 22 trasy: 10 GET, 6 POST, 3 PUT, 3 DELETE, 0 PATCH (`docs/api.md`) | |
| Kody HTTP (3) | SPEŁNIONE | SPEŁNIONE | 200, 201, 202, 204, 400, 401, 403, 404, 409, 429, 503; jeden format błędu (`apps/api/src/common/http-exception.filter.ts`) | |
| Poprawne zapytania do bazy (3) | SPEŁNIONE | SPEŁNIONE | Prisma, transakcje, `groupBy` bez N+1, wąskie `select`. Po: indeksy na `Session.taskId`, `Session(userId, createdAt)`, `Requirement.sessionId`, `Requirement.sessionPhaseId` (migracja `20261220085014_add_foreign_key_indexes`) | Indeksy na kluczach obcych (P1, zrobione) |
| Zarządzanie połączeniami z bazą (3) | SPEŁNIONE | SPEŁNIONE | Jeden globalny `PrismaService`, zamykanie przy wyłączeniu. Po: jawna pula: maks. 10 połączeń, 5 s oczekiwania, 30 s bezczynności (`apps/api/src/prisma/prisma.service.ts`, test `prisma.service.spec.ts`). Przed: oczekiwanie bez limitu | Jawne ustawienia puli (P1, zrobione) |
| Uwierzytelnianie i autoryzacja (3) | SPEŁNIONE | SPEŁNIONE | argon2, ciasteczko `httpOnly`/`Secure`/`SameSite=Lax`, sesje w Redis, globalny guard, guard ról, 404 dla cudzych sesji, sprawdzenie przy połączeniu WebSocket. Po: PostgreSQL i Redis dostępne tylko z `127.0.0.1` (`docker-compose.yml`) | Porty baz tylko lokalnie (P1, zrobione) |
| SQL Injection, XSS (3) | SPEŁNIONE | SPEŁNIONE | Prisma z parametrami, brak `dangerouslySetInnerHTML`, walidacja `whitelist` + `forbidNonWhitelisted`. Po: nagłówki CSP, `X-Frame-Options`, `nosniff`, `Referrer-Policy`, `Permissions-Policy` (`apps/web/security-headers.conf`); brak `X-Powered-By`; ogólny błąd przy nieudanym sprawdzeniu logowania w WebSocket; test `apps/api/test/security.e2e-spec.ts` i test XSS w `web` | Nagłówki bezpieczeństwa i testy (P1, zrobione) |
| Efektywne przetwarzanie zapytań (3) | SPEŁNIONE | SPEŁNIONE | Paginacja z limitem, Redis jako bufor zapisów tablicy, p95 historii 5 ms przy 50 sesjach (T25). Po: gzip w nginx: bundle JS 651 KB → 241 KB | gzip (P1, zrobione) |
| Cachowanie (3) | SPEŁNIONE | SPEŁNIONE | `apps/api/src/cache/` (interfejs `Cache`, Redis, TTL 10 min, wersjonowane unieważnianie), testy `cache.e2e-spec.ts`, `catalog-cache.e2e-spec.ts`; cache plików statycznych w nginx | |

## Dodatkowe kryteria (40 pkt)

| Kryterium | Przed | Po | Dowód | Poprawka (priorytet) |
|---|---|---|---|---|
| Oryginalne podejście (5) | SPEŁNIONE | SPEŁNIONE | Harness sterowany kodem, tablica jako tekst, nowe wymagania w trakcie sesji, osobny oceniający (`apps/api/src/harness/`) | Opis w README (P1, zrobione) |
| Nowoczesne technologie i metody (5) | SPEŁNIONE | SPEŁNIONE | Structured outputs OpenAI, push-to-talk ElevenLabs, skrypty Lua w Redis, WebSocket, TDD, CI/CD z obrazami w GHCR, proces z Claude Code (`.claude/`) | |
| Realizacja zaplanowanych funkcji (5) | SPEŁNIONE | SPEŁNIONE | F1-F8 z `docs/product.md` w kodzie; iteracje 1 i 2 zrobione. Po: T24 i T25 zamknięte, specyfikacje 001-005, 007, 008 jako `implemented` (decyzja autora 20.12.2026) | 006 czeka na test mikrofonu (006/A7) |
| Spójność rozwiązania (5) | SPEŁNIONE | SPEŁNIONE | Dokumenty zgodne z kodem; poprawione `docs/api.md` (błąd połączenia WebSocket) i `docs/architecture.md` (pula, nagłówki, porty, komunikaty) | |
| Czytelność kodu (4) | SPEŁNIONE | SPEŁNIONE | Strict TypeScript bez `any`, ESLint `recommendedTypeChecked`, nazwane stałe, JSDoc | Podział `sessions.service.ts` (673 linie) i `SessionPage.tsx` (650 linii) (P2, nie zrobione: ryzyko regresji przed obroną) |
| Komentarze i dokumentacja (3) | CZĘŚCIOWO | SPEŁNIONE | Przed: brak `README.md`. Po: `README.md` (uruchomienie, tryb offline, pierwszy admin, testy, architektura, linki) | README (P0, zrobione) |
| DRY (3) | SPEŁNIONE | SPEŁNIONE | Jeden klient HTTP w `web`, jedna walidacja dla REST i WebSocket, wspólna paginacja. Wyjątek: palety tablicy w `api` i `web` (lustro kontraktu) | Paleta z `GET /api/modes` (P2, nie zrobione) |
| Najlepsze praktyki (10) | SPEŁNIONE | SPEŁNIONE | Specyfikacja przed kodem, TDD, Conventional Commits, CI z testami e2e i kontrolą migracji, sekrety w `.env` (nigdy w repo), obraz `api` bez roota | `.gitignore` po angielsku i z `.claude/worktrees/` (P1, zrobione) |

## Agent Skills (narzędzia procesu, nie część aplikacji)

Projekt ma 11 skilli Claude Code w `.claude/skills/`. Prowadzą proces: mapa decyzji, specyfikacja, tickety z grafem zależności, implementacja z TDD, przegląd względem specyfikacji, retrospektywa. Porównałem je z oficjalnymi źródłami:

- Specyfikacja Agent Skills: https://agentskills.io/specification (wymagane `name` i `description`, nazwa = folder, treść poniżej 500 linii, `scripts/`, `references/`, `assets/`).
- Anthropic, dobre praktyki: https://platform.claude.com/docs/en/agents-and-tools/agent-skills/best-practices (opis w 3. osobie: co robi i kiedy; skrypty do kroków deterministycznych; co najmniej 3 ewaluacje).
- Claude Code, skille: https://code.claude.com/docs/en/skills (`disable-model-invocation`, `argument-hint`, `$ARGUMENTS`).
- anthropics/skills, skill-creator: https://github.com/anthropics/skills (ewaluacje w `evals/evals.json`, zapytania, które mają i nie mają uruchamiać skilla).
- openai/skills, skill-creator: https://github.com/openai/skills (tylko `name` i `description`, brak plików dla ludzi w folderze skilla, test "prompty, które powinny wybrać skill, i podobne, które nie").

Co poprawiłem i dlaczego:

| Zmiana | Uzasadnienie |
|---|---|
| Opisy 5 skilli zaczynają się od tego, co robią; "Stage 0N" na końcu | Model wybiera skill po opisie; pierwsze słowa mają nieść sygnał |
| Opis `grill-me` w 3. osobie; usunięty `grill-me/about.md` | Tekst skopiowany z zewnętrznej strony, sprzeczny z projektem (wspominał pliki i skille, których tu nie ma) |
| `grill-with-docs` ma reguły wpisane wprost zamiast odwołania do numerów reguł innego skilla | Odwołanie psuło się po zmianie numeracji |
| `handoff` i `spec-review` używają `$ARGUMENTS` i mówią, co robić bez argumentu | Wcześniej `argument-hint` był, ale treść go nie używała |
| `implement`: status `in-review` przed commitem, `in-progress` na starcie, testy e2e tylko poza równoległym uruchomieniem | Status nie trafiał do commita; równoległe e2e na jednej bazie dają losowe błędy |
| `implement-spec`: commit statusu `in-progress` na `main`, testy e2e po scaleniu, po jednym | Inaczej scalanie gałęzi ticketu kończyło się konfliktem |
| `to-tickets/dag.mjs`: zależność w tej samej fali musi być we wcześniejszej grupie; test `dag.test.mjs` (5 testów) | Skrypt przepuszczał zależność w późniejszej grupie tej samej fali, choć instrukcja tego zabrania |
| Ewaluacje `evals/evals.json` dla `implement`, `to-tickets`, `spec-review` | 29 zapytań wyzwalających i 4 przypadki z wynikiem do sprawdzenia poleceniem |

Wyniki ewaluacji skilli: sekcja "Weryfikacja".

## Weryfikacja

| Co | Wynik | Status |
|---|---|---|
| Lint, typecheck (oba projekty) | 0 błędów | VERIFIED |
| Testy jednostkowe `api` | 225 z 225 (przed: 224) | VERIFIED |
| Testy `web` | 268 z 268, 23 pliki (przed: 250) | VERIFIED |
| Testy integracyjne `api` z PostgreSQL i Redis | 346 z 346, 27 zestawów (przed: 340) | VERIFIED |
| Każda zmiana schematu ma migrację (`prisma:check`) | "No difference detected." | VERIFIED |
| Graf ticketów (`dag.mjs check`, `dag.test.mjs`) | OK, 29 ticketów; 5 z 5 testów | VERIFIED |
| Cała aplikacja w Docker (`docker compose up --build`, czysta baza) | 4 kontenery zdrowe, `/api/health` ok | VERIFIED |
| Nagłówki bezpieczeństwa, gzip, brak `X-Powered-By`, porty baz na 127.0.0.1 | Sprawdzone `curl` i `docker port` | VERIFIED |
| Przepływ w przeglądarce z prawdziwym AI: rejestracja z walidacją, zadanie, sesja, tablica, 2 odpowiedzi agenta, 2 notatki na żywo, odświeżenie i wznowienie, koniec, wynik 25/100 po około 12 s, historia, postępy | Działa; brak błędów CSP w konsoli; głos agenta odtworzony | VERIFIED |
| Sesja porzucona (koniec bez wiadomości), usunięcie sesji z komunikatem | Działa | VERIFIED |
| Komunikaty sukcesu: profil, zadanie, zmiana roli, usunięcie sesji | Widoczne w przeglądarce | VERIFIED |
| Komunikat po usunięciu konta | Test `App.test.tsx`; w przeglądarce nie sprawdzony | PARTIAL |
| Panel admina: walidacja pustego formularza, nowe zadanie, zmiana roli | Działa | VERIFIED |
| Widok telefonu, tabletu, desktopu | 18 zrzutów w `screenshots/` (375, 768, 1280 px) | VERIFIED |
| Tryb offline (`OPENAI_API_KEY=`) | API startuje z ostrzeżeniem o trybie offline, `/api/health` ok | VERIFIED |
| Tryby Product Sense i Product Decomposition ze zmianą faz | Paleta Product Sense sprawdzona w przeglądarce; zmiany faz z prawdziwym AI w próbie T24 (6 z 6), nie w tej weryfikacji | PARTIAL |
| Mówienie do prawdziwego mikrofonu (006/A7) | Nie wykonane | NOT TESTED |
| Ewaluacje wyzwalania skilli (29 zapytań z `evals.json`, świeża sesja `claude -p` w trybie plan, 1 przebieg na zapytanie) | 29 z 29: 12 zapytań wywołało właściwy skill, 17 zapytań "nie powinno" wywołało inny skill albo żaden. skill-creator zaleca 3 przebiegi na zapytanie; zrobiłem 1 | PARTIAL |
| Ewaluacje wyniku skilli (4 przypadki z `evals.json`) | Nie uruchomione: każdy wymaga pełnej sesji agenta w osobnym worktree | NOT TESTED |

## Co zostaje niekompletne

- Specyfikacja 006 (głos) zostaje `approved` do testu z prawdziwym mikrofonem.
- P2 nie zrobione: tokeny kolorów, zakładka w URL, strona 404, odświeżanie postępów przy otwarciu zakładki, podział dwóch dużych plików, paleta z API.
- Brak wdrożenia na serwer (decyzja z 24.11.2026); CD kończy się na obrazach w GHCR.
- Historia gita: 140 ze 195 commitów ma autora "Claude". Zmiana historii wymagałaby force push na `main`, więc jej nie ruszam. Odpowiedź na to pytanie jest w `questions.md` (pytanie 19).

## Ryzyka na prezentacji

| Ryzyko | Co robić |
|---|---|
| Wolna albo nieudana odpowiedź OpenAI | Tryb offline z `demo.md`; ponowna ocena z historii |
| Logowanie nie działa przez adres IP | Używać `http://localhost:8080` |
| Agent nie wypuści nowego wymagania w krótkim demo | Powiedzieć wprost, że plan wypuszcza je w trakcie sesji; pokazać listę w próbie T24 |
| Pytanie o autorstwo kodu | Pytanie 19 w `questions.md` |
| Dane z testów e2e w bazie demo | Testy e2e używają tej samej bazy co `docker compose`. Przed demo nie uruchamiać e2e na tej bazie albo zacząć od czystych wolumenów |

## Co daje najwięcej punktów i co pokazać jako dowód

1. Działające demo od logowania do wyniku z prawdziwym AI (Frontend 3-4, Backend 1, Kompletność).
2. Zielone CI na GitHub i liczby testów z tabeli wyżej (Najlepsze praktyki, Jakość kodu).
3. `docs/api.md`: 22 trasy, kody HTTP, sekcja "Course grading coverage" (Backend 2).
4. DevTools: nagłówki CSP i gzip; `redis-cli --scan --pattern 'cache:*'` (Backend 4-5).
5. `apps/api/src/harness/` i `docs/architecture.md`, sekcja "Agent harness" (Innowacyjność).
6. Próba T24 z pomiarami czasu i kosztu (`docs/plans/tickets/T24-ai-trial.md`).
