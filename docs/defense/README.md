# Materiały do obrony

Ten folder jest po polsku, bo obrona jest po polsku (wyjątek od reguły języka w `CLAUDE.md`, decyzja z 20.12.2026).

| Plik | Do czego |
|---|---|
| [project-explained.md](project-explained.md) | Projekt w 10 minut: diagramy, technologie, plan nauki |
| [audit.md](audit.md) | Każde kryterium oceny z dowodem w kodzie, poprawki przed obroną, wyniki testów, ryzyka |
| [demo.md](demo.md) | Przygotowanie, scenariusz demo minuta po minucie, wariant awaryjny |
| [presentation.md](presentation.md) | 10 slajdów: cel, treść i tekst prezentera |
| [questions.md](questions.md) | 21 pytań prowadzącego z odpowiedziami i dowodami |
| [screenshots/](screenshots/) | Zrzuty ekranu: telefon (375 px), tablet (768 px), desktop (1280 px), sesja na żywo |

## Projekt w skrócie

**Problem.** Rozmowy rekrutacyjne z projektowania produktu i systemów trudno ćwiczyć samemu. Potrzebna jest osoba, która zada pytanie, doda nowe wymaganie w połowie i oceni odpowiedź. Zwykły czat z AI nie pilnuje czasu, nie widzi diagramu i ocenia sam siebie.

**Cel.** Aplikacja webowa, w której użytkownik rozwiązuje zadanie na tablicy, agent AI prowadzi rozmowę jak rekruter, a osobna ocena po sesji daje wynik 0 do 100 według stałych kryteriów.

**Funkcje.** Konto i logowanie. Katalog 12 zadań w 3 trybach i 3 poziomach, wybór z listy albo losowanie. Sesja na żywo: tablica na fazę, rozmowa tekstem i głosem, nowe wymagania, notatki na żywo, zmiana fazy, zegary. Ocena w tle z ponowieniem po błędzie. Historia, szczegóły sesji, postępy. Panel admina: katalog zadań i role. Widok na telefonie.

**Technologie i dlaczego.**

| Technologia | Dlaczego |
|---|---|
| React, TypeScript, Tailwind | Komponenty i typy po obu stronach; spójny wygląd bez własnego CSS |
| React Flow | Gotowa tablica z węzłami i krawędziami |
| NestJS | Moduły, guardy i walidacja wspólne dla REST i WebSocket |
| Socket.IO | Zdarzenia sesji na żywo z serwera; ponowne łączenie wbudowane |
| PostgreSQL, Prisma | Trwałe dane, typowane zapytania, migracje sprawdzane w CI |
| Redis | Sesje logowania, limit logowania, cache, stan sesji na żywo, który przetrwa restart |
| OpenAI (structured outputs) | Odpowiedź zawsze w schemacie JSON, więc kod może jej ufać |
| ElevenLabs | Mowa na tekst i tekst na mowę po polsku i angielsku |
| Docker, GitHub Actions | Jedno polecenie uruchamia całość; każdy push przechodzi testy i budowę obrazów |

**Architektura i przepływ danych.** Przeglądarka rozmawia tylko z nginx (`web`). nginx podaje frontend i przekazuje `/api` oraz `/socket.io` do NestJS (`api`). REST obsługuje zasoby, WebSocket sesję na żywo. Wiadomość użytkownika trafia do kolejki sesji; kod buduje kontekst (faza, zadanie z ukrytymi notatkami, tablica jako tekst, rozmowa, podpowiedź planu) i robi 1 wywołanie modelu. Odpowiedź zapisuje się w PostgreSQL i wraca do przeglądarki jako zdarzenie. Po końcu sesji osobne wywołanie ocenia ją według rubryki. Szczegóły: `docs/architecture.md`, diagramy: `docs/diagrams/productlab.drawio`.

**Ograniczenia.** Tylko lokalnie w Docker, jedna instancja API, koszt głosu w długich sesjach, zmienność oceny AI, brak weryfikacji emaila.

**Dalszy rozwój.** Otwarty mikrofon z przerywaniem, odpowiedzi strumieniowane, zadania generowane przez AI, kolejka zdarzeń w Redis dla kilku instancji API, logowanie OAuth.
