# Pytania prowadzącego i odpowiedzi

Odpowiedzi opierają się na kodzie i pomiarach z repozytorium. Przy każdej jest plik, który można otworzyć jako dowód.

## Architektura

**1. Dlaczego kod steruje rozmową, a nie sam model AI?**
Model dostaje jedno pytanie na turę i zwraca odpowiedź w stałym formacie JSON. O tym, kiedy agent mówi, kiedy pojawia się nowe wymaganie i kiedy proponuje kolejną fazę, decyduje kod: kolejka sesji, plan wywiadu i timery. Dzięki temu rozmowa jest przewidywalna, testowalna bez prawdziwego AI i działa z tanim modelem. Tak samo radzą frameworki Rasa CALM i Pipecat Flows.
Dowód: `apps/api/src/harness/interview-plan.ts`, `session-queue.ts`, `own-turn-triggers.ts`; opis w `docs/architecture.md`, sekcja "Agent harness".

**2. Jak AI "widzi" tablicę?**
Nie jako obraz. Tłumacz tablicy zamienia węzły i krawędzie React Flow na krótki tekst: elementy według typu, połączenia, elementy bez połączeń i listę zmian od poprzedniej tury. Samo przesunięcie elementu nie jest zmianą. Modele lepiej rozumieją diagram opisany tekstem niż obraz, bo na obrazie mylą kierunek strzałek.
Dowód: `apps/api/src/harness/board-translator.ts` i jego testy.

**3. Co jest w PostgreSQL, a co w Redis?**
PostgreSQL trzyma wszystkie trwałe dane: użytkowników, zadania, sesje, wiadomości, tablice, wyniki. Redis trzyma sesje logowania, limit prób logowania, cache i stan sesji na żywo (tablica, terminy, faza). Tablica trafia do PostgreSQL 30 sekund po pierwszej niezapisanej zmianie, przy zmianie fazy i na końcu sesji. Restart API nic nie traci, bo terminy są w Redis jako znaczniki czasu.
Dowód: `docs/architecture.md`, sekcja "Redis"; `apps/api/src/sessions/boards.service.ts`.

**4. Dlaczego REST i WebSocket jednocześnie?**
REST obsługuje zasoby: konto, zadania, sesje, wyniki, postępy. WebSocket (Socket.IO) obsługuje sesję na żywo: wiadomości, zmiany tablicy, notatki, nowe wymagania, zegar, nagrania głosu. Serwer sam wysyła zdarzenia, więc widok zmienia się bez przeładowania strony.
Dowód: `docs/api.md`; `apps/api/src/realtime/realtime.gateway.ts`.

## Technologie

**5. Dlaczego NestJS, Prisma i React Flow?**
NestJS daje moduły, wstrzykiwanie zależności, guardy i pipe'y walidacji, więc uwierzytelnianie i walidacja działają tak samo dla REST i WebSocket. Prisma daje typowane zapytania i migracje; CI sprawdza, że każda zmiana schematu ma migrację. React Flow daje gotową tablicę z węzłami i krawędziami, więc nie piszemy edytora diagramów od zera. Stos był częścią zgłoszonego tematu projektu.

**6. Dlaczego głos działa w trybie "przytrzymaj, aby mówić", a nie jako otwarty mikrofon?**
Push-to-talk usuwa problem wykrywania końca wypowiedzi i echa głośnika. Mercor opisuje to jako najtrudniejszą część rozmów głosowych z AI. Pomiar: 14 z 14 prób głosowych poniżej 8 sekund od końca nagrania do początku odpowiedzi agenta.
Dowód: `docs/plans/tickets/T24-ai-trial.md`.

## Działanie i uzasadnienie

**7. Jak wiadomo, że ocena jest uczciwa?**
Ocena to osobne wywołanie AI po sesji, z rubryką kryteriów dla każdej fazy. Oceniający nie widzi notatek prowadzącego, więc nie ocenia "własnych" uwag. Wynik ogólny liczy kod: `round((s - 1) / 4 * 100)`, gdzie `s` to średnia ocen kryteriów. Model nie wymyśla tej liczby.
Dowód: `apps/api/src/evaluation/score.ts` i `score.spec.ts`.

**8. Co się dzieje, gdy OpenAI nie odpowie albo odpowie źle?**
Każda odpowiedź musi pasować do schematu JSON (structured outputs). Przy błędzie jest jedna ponowna próba, potem stałe zdanie zastępcze. Ocena ma jedną ponowną próbę, potem status `EVALUATION_FAILED` i przycisk "Oceń ponownie". W próbie 10 sesji: 1 odpowiedź na 177 złamała schemat i ponowna próba ją naprawiła, 0 zdań zastępczych, 0 nieudanych ocen.
Dowód: `apps/api/src/harness/interviewer.ts`; `docs/plans/tickets/T24-ai-trial.md`.

**9. Ile kosztuje i jak szybka jest jedna sesja?**
OpenAI: 0,008 do 0,011 USD za sesję 15-minutową, 0,021 do 0,025 USD za 25 minut trybu Product Decomposition. Pierwsza odpowiedź agenta: p50 3,2 s, p95 5,8 s (cel p95 poniżej 6 s). Głos ElevenLabs jest droższy: do 0,15 USD za 25 minut z głosem przy każdej wiadomości.
Dowód: `docs/plans/tickets/T24-ai-trial.md`.

**10. Gdzie jest PUT i DELETE i jakie kody HTTP zwracacie?**
22 trasy REST, w tym 3 PUT (`/api/users/me`, `/api/users/:id/role`, `/api/tasks/:id`) i 3 DELETE (`/api/users/me`, `/api/tasks/:id`, `/api/sessions/:id`). Kody: 201 przy tworzeniu, 204 przy usuwaniu, 202 przy ponownej ocenie, 400 przy błędnych danych, 401 bez logowania, 403 bez roli, 404 dla cudzej sesji, 409 przy konflikcie (druga aktywna sesja, zajęty email, ostatni admin), 429 przy zbyt wielu próbach logowania. Każdy błąd ma ten sam format.
Dowód: `docs/api.md`; `apps/api/src/common/http-exception.filter.ts`; testy e2e w `apps/api/test/`.

## Testowanie

**11. Jak testowaliście projekt?**
Testy jednostkowe (Jest w `api`, Vitest w `web`), testy integracyjne `api` z prawdziwym PostgreSQL i Redis, oraz testy ręczne w przeglądarce na komputerze i na szerokości telefonu. Model AI, ElevenLabs i zegar mają w testach atrapy, więc testy są szybkie i powtarzalne. CI uruchamia wszystko przy każdym pushu, buduje obrazy Docker i sprawdza całą aplikację przez nginx. Kod harnessu ma wymagane pokrycie testami w CI. Liczby testów są w `docs/defense/audit.md`.
Dowód: `.github/workflows/ci-cd.yml`; `apps/api/jest.config.js`.

**12. Czy AI było testowane na prawdziwym modelu?**
Tak. Próba T24: 10 sesji z prawdziwymi kluczami we wszystkich trybach, poziomach i obu językach, 3 z głosem. Próba znalazła 3 błędy (m.in. model nie proponował zmiany fazy), każdy naprawiony z testem napisanym najpierw.
Dowód: `docs/plans/tickets/T24-ai-trial.md`, `docs/plans/trials/2026-11-25-T24-transcripts.md`.

## Bezpieczeństwo

**13. Jak działa logowanie i autoryzacja?**
Hasła są haszowane algorytmem argon2. Sesja logowania to losowy identyfikator (32 bajty) w ciasteczku `httpOnly`, `Secure`, `SameSite=Lax`; dane sesji są w Redis i wygasają po 7 dniach bez aktywności. Globalny guard wymaga logowania dla każdej trasy oprócz kilku publicznych. Guard ról chroni panel admina. Rola jest czytana z bazy przy każdym żądaniu, więc odebranie roli działa od razu. Cudza sesja zwraca 404, żeby nie zdradzać, że istnieje. WebSocket sprawdza to samo ciasteczko przy połączeniu.
Dowód: `apps/api/src/auth/`; `apps/api/src/sessions/sessions.service.ts` (`assertOwner`).

**14. Jak chronicie się przed SQL Injection i XSS?**
SQL: wszystkie zapytania idą przez Prisma z parametrami; kilka zapytań surowych używa szablonów z parametrami, nigdy sklejania tekstu. XSS: React wyświetla tekst jako tekst, w kodzie nie ma `dangerouslySetInnerHTML`. Do tego nagłówek Content-Security-Policy w nginx blokuje skrypty spoza aplikacji. Walidacja odrzuca nieznane pola i za długie wartości. Test e2e zapisuje ładunek XSS i SQL i sprawdza, że wraca bez zmian jako tekst, a baza działa dalej.
Dowód: `apps/web/security-headers.conf`; `apps/api/src/common/validation.ts`; `apps/api/test/security.e2e-spec.ts`.

**15. Czy użytkownik może wyciągnąć od agenta ukryte notatki zadania?**
REST nigdy ich nie zwraca, co sprawdza test. Prowadzący AI widzi je w kontekście, bo potrzebuje oczekiwanych tematów i planowanych wymagań; prompt zabrania ich pokazywania. Model językowy da się czasem namówić do ich zdradzenia. To ryzyko akceptujemy: to aplikacja do ćwiczeń, więc użytkownik oszukuje tylko siebie.
Dowód: `apps/api/src/harness/context-builder.ts`; `apps/api/test/available-tasks.e2e-spec.ts`.

## Ograniczenia i rozwój

**16. Jakie są ograniczenia projektu?**
Aplikacja działa lokalnie w Docker; nie ma wdrożenia na serwer (decyzja z 24.11.2026). Działa jedna instancja API. Ocena AI może się różnić między próbami. Głos jest drogi przy długich sesjach. W sesji po angielsku nowe wymagania z katalogu zostają po polsku. Nie ma weryfikacji adresu email.

**17. Jak przeskalować aplikację?**
Stan sesji na żywo i cache są już w Redis. Kolejka zdarzeń i timery są za interfejsami (`EventQueue`, `Timers`), więc można je przenieść do Redis bez zmiany harnessu. Potem kilka instancji API za load balancerem z jednym właścicielem każdej sesji.
Dowód: `docs/architecture.md`, sekcja "Scaling path".

**18. Dlaczego nie użyliście gotowego frameworka agentów, np. LangChain?**
Potrzebujemy jednego wywołania modelu na turę z wymuszonym schematem odpowiedzi. Resztę robi zwykły kod, który łatwo przetestować. Framework dodałby zależności i warstwę, której nie potrzebujemy. Klient LLM jest za interfejsem `LlmClient`, więc dostawcę można zmienić w jednym miejscu.

## Pytania krytyczne

**19. Czy to Ty napisałeś ten kod? W historii widać commity od "Claude".**
Projekt powstał w procesie wspieranym przez AI (Claude Code), który sam zaprojektowałem i opisałem w `.claude/README.md`. Ja podejmowałem decyzje produktowe i techniczne (zapisane z datami w `docs/product.md` i `docs/architecture.md`), zatwierdzałem specyfikacje i plan. AI pisało kod według zatwierdzonych specyfikacji, metodą TDD, a każdą zmianę sprawdzały testy, przegląd i CI. Odpowiadam za każdą decyzję i potrafię ją uzasadnić.

**20. Paleta tablicy jest zapisana i w `api`, i w `web`. Czy to nie łamie DRY?**
To świadome lustro kontraktu między klientem a serwerem w repozytorium bez wspólnej paczki. Serwer i tak sprawdza każdą tablicę, więc rozjazd nie przepuści złych danych. Kolejny krok to wysyłanie palety w `GET /api/modes`.

**21. Co zrobiliście przed obroną?**
Audyt względem kryteriów oceny z dowodami w kodzie. Poprawki: README z instrukcją uruchomienia, komunikaty sukcesu w UI, nagłówki bezpieczeństwa i kompresja w nginx, indeksy na kluczach obcych, jawne ustawienia puli połączeń, test bezpieczeństwa, porządki w skillach Claude Code. Szczegóły: `docs/defense/audit.md`.
