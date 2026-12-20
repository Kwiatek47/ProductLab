# Prezentacja: slajdy i tekst prezentera

Czas: około 12 minut, w tym 6 minut demo na żywo. Każdy slajd ma jeden cel. Tekst prezentera można mówić własnymi słowami; liczby i nazwy plików są sprawdzone.

## Slajd 1. ProductLab

- Cel: powiedzieć w jednym zdaniu, co to jest.
- Na slajdzie: nazwa, jedno zdanie, zrzut ekranu sesji (`docs/defense/screenshots/desktop-session.png`).

> ProductLab to platforma do ćwiczenia rozmów rekrutacyjnych z projektowania produktu i systemów. Rozwiązujesz zadanie na tablicy, a rozmowę prowadzi agent AI. Na końcu dostajesz ocenę według stałych kryteriów.

## Slajd 2. Problem

- Cel: pokazać, po co to jest.
- Na slajdzie: 3 punkty: rozmowy "product sense" i "system design" ćwiczy się z drugą osobą; mało okazji do ćwiczeń z informacją zwrotną; zwykły czat z AI nie trzyma struktury rozmowy ani czasu.

> Takie rozmowy trudno ćwiczyć samemu. Potrzebna jest druga osoba, która zada pytanie, doda nowe wymaganie w połowie i oceni odpowiedź. Zwykły czat z modelem tego nie robi: nie pilnuje czasu, nie widzi diagramu i ocenia sam siebie.

## Slajd 3. Rozwiązanie

- Cel: pokazać zakres funkcji.
- Na slajdzie: 3 tryby (Product Decomposition, Product Sense, System Design), 3 poziomy, PL lub EN; tablica na fazę; rozmowa tekstem i głosem; nowe wymagania w trakcie; notatki na żywo; ocena 0 do 100 z uzasadnieniem; historia i postępy; panel admina.

> Tryb to lista faz. Każda faza ma swoją tablicę, swój czas, 15 minut, i swoje kryteria oceny. Agent zadaje pytania, reaguje na zmiany na tablicy i w trakcie dodaje nowe wymaganie, tak jak robi to rekruter.

## Slajd 4. Architektura

- Cel: pokazać przepływ danych.
- Na slajdzie: diagram z `docs/diagrams/productlab.drawio` (strona "High-level system design") albo: Przeglądarka → nginx (web) → NestJS (api) → PostgreSQL, Redis, OpenAI, ElevenLabs.

> Przeglądarka rozmawia tylko z nginx. nginx podaje frontend React i przekazuje `/api` i `/socket.io` do serwera NestJS. REST obsługuje zasoby, WebSocket obsługuje sesję na żywo. Tylko serwer zna klucze OpenAI i ElevenLabs. PostgreSQL trzyma trwałe dane, Redis trzyma sesje logowania, cache i stan sesji na żywo. Całość startuje jednym poleceniem `docker compose up`.

## Slajd 5. Jak działa agent

- Cel: pokazać najbardziej oryginalną część.
- Na slajdzie: "Kod steruje rozmową, AI tylko mówi": kolejka sesji, plan wywiadu, timery → 1 wywołanie modelu na turę → odpowiedź w schemacie JSON. Tablica jako tekst. Osobny oceniający po sesji.

> Najważniejsza decyzja: o przebiegu rozmowy decyduje kod, a model tylko formułuje wypowiedź. Kod wie, która jest faza, ile zostało czasu, które tematy już padły i kiedy wypuścić nowe wymaganie. Tablicę zamieniamy na krótki tekst, bo modele lepiej czytają opis niż obraz. Ocena to osobne wywołanie po sesji. Wynik 0 do 100 liczy kod ze średniej ocen kryteriów, a nie model.

## Slajd 6. Demo na żywo

- Cel: pokazać, że to działa.
- Scenariusz: `docs/defense/demo.md`.

## Slajd 7. Jakość i bezpieczeństwo

- Cel: dać dowody, nie deklaracje.
- Na slajdzie: liczby testów (z `docs/defense/audit.md`), zielone CI, argon2 + ciasteczko httpOnly + guardy ról, Prisma z parametrami, CSP w nginx, cache w Redis z unieważnianiem, p95 historii 5 ms przy 50 sesjach jednego użytkownika (pomiar T25).

> Każda funkcja ma specyfikację z kryteriami akceptacji i testy. Testy integracyjne działają na prawdziwym PostgreSQL i Redis. CI uruchamia lint, typecheck, testy, sprawdza migracje, buduje obrazy i odpala całą aplikację w Docker. Bezpieczeństwo: hasła w argon2, sesja w ciasteczku httpOnly, guard logowania i guard ról, cudza sesja zwraca 404, zapytania przez Prisma, nagłówek CSP.

## Slajd 8. Pomiary z prawdziwym AI

- Cel: pokazać, że AI zostało sprawdzone, nie tylko podłączone.
- Na slajdzie: 10 sesji próby T24; pierwsza odpowiedź p95 5,8 s; koszt OpenAI 0,008 do 0,025 USD na sesję; 1 błąd formatu na 177 wywołań, naprawiony ponowną próbą; 3 błędy znalezione i naprawione.

> Przed oddaniem przeprowadziłem 10 sesji z prawdziwym modelem we wszystkich trybach. Pierwsza odpowiedź agenta przychodzi w 3 sekundy, w 95 procentach przypadków poniżej 6 sekund. Sesja kosztuje około 1 do 2,5 centa. Próba znalazła 3 błędy, na przykład model nie proponował przejścia do kolejnej fazy. Każdy naprawiłem z testem.

## Slajd 9. Ograniczenia i dalszy rozwój

- Cel: pokazać świadomość granic projektu.
- Na slajdzie: Ograniczenia: tylko lokalnie, jedna instancja API, koszt głosu, zmienność oceny AI. Dalej: otwarty mikrofon, odpowiedzi strumieniowane, zadania generowane przez AI, wiele instancji API (kolejka zdarzeń w Redis), logowanie OAuth.

> Aplikacja działa lokalnie i na jednej instancji serwera. Interfejsy kolejki zdarzeń i timerów są przygotowane na przeniesienie do Redis, co pozwoli uruchomić kilka instancji. Następne kroki to otwarty mikrofon, strumieniowanie odpowiedzi i zadania generowane przez AI.

## Slajd 10. Podsumowanie

- Cel: zamknąć jednym zdaniem i przejść do pytań.
- Na slajdzie: 3 punkty: działa od początku do końca w Docker, także bez kluczy; agent sterowany kodem i sprawdzony na prawdziwym modelu; każda funkcja ma specyfikację, testy i CI.

> ProductLab działa od logowania do wyniku, także bez kluczy API. Chętnie odpowiem na pytania.
