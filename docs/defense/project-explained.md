# ProductLab w 10 minut

Wersja dla studenta: krótko, z diagramami. Szczegóły są w `docs/architecture.md`.

## 1. Co to jest

**Symulator rozmowy rekrutacyjnej.** Rysujesz rozwiązanie na tablicy, AI zadaje pytania jak rekruter, na końcu dostajesz ocenę 0-100.

- 3 tryby: Product Sense, System Design, Product Decomposition (oba naraz plus projekt UI).
- 3 poziomy: Junior, Mid, Senior.
- Rozmowa po polsku albo angielsku, tekstem albo głosem.

## 2. Co robi użytkownik

```mermaid
flowchart LR
    A[Logowanie] --> B[Wybór zadania]
    B --> C[Sesja: tablica + rozmowa]
    C --> D[Zakończ]
    D --> E[Ocena AI w tle]
    E --> F[Wynik, historia, postępy]
```

Jedna faza trwa 15 minut. W trakcie AI może dodać **nowe wymaganie**, np. "system ma działać przy słabym zasięgu".

## 3. Z czego się składa

```mermaid
flowchart LR
    U[Przeglądarka] --> W[web: nginx + React]
    W -->|REST i WebSocket| A[api: NestJS]
    A --> P[(PostgreSQL)]
    A --> R[(Redis)]
    A --> O[OpenAI]
    A --> E[ElevenLabs]
```

Najważniejsze zasady:

- Przeglądarka rozmawia **tylko z nginx**. nginx podaje stronę i przekazuje resztę do API.
- **Tylko API** zna klucze do OpenAI i ElevenLabs.
- Całość startuje jednym poleceniem: `docker compose up --build`.

## 4. Technologie: co robi każda

| Technologia | Rola w projekcie | Prosto mówiąc |
|---|---|---|
| React + TypeScript | Interfejs w przeglądarce | Klocki ekranu, które same się odświeżają |
| Tailwind CSS | Wygląd | Style pisane klasami, np. `bg-indigo-600` |
| React Flow | Tablica | Gotowy edytor diagramów: węzły i strzałki |
| NestJS | Serwer API | Porządek w backendzie: moduły, strażnicy logowania, walidacja |
| Socket.IO | Sesja na żywo | Stałe połączenie: serwer sam wysyła nowe wiadomości |
| PostgreSQL + Prisma | Trwałe dane | Baza SQL; Prisma to typowany "tłumacz" z kodu na SQL |
| Redis | Szybka pamięć | Sesje logowania, cache, stan sesji na żywo |
| OpenAI | Prowadzący i oceniający | Model językowy; odpowiada w ściśle określonym JSON |
| ElevenLabs | Głos | Mowa na tekst i tekst na mowę |
| Docker + GitHub Actions | Uruchamianie i CI | Kontenery na wszystko; testy przy każdym pushu |

## 5. REST czy WebSocket?

- **REST** = pytasz, serwer odpowiada. Np. "daj listę zadań" (`GET /api/tasks/available`).
- **WebSocket** = otwarta linia. Serwer sam mówi "agent odpowiedział" (`message:new`).
- REST obsługuje konto, zadania, historię. WebSocket obsługuje trwającą sesję.

## 6. Jedna tura rozmowy

```mermaid
sequenceDiagram
    participant U as Użytkownik
    participant A as API
    participant K as Kolejka sesji
    participant O as OpenAI
    U->>A: wiadomość (WebSocket)
    A->>K: zdarzenie do kolejki
    K->>K: buduje kontekst: faza, zadanie, tablica jako tekst
    K->>O: 1 wywołanie modelu
    O-->>K: JSON: say, notes, coveredTopics
    K-->>U: odpowiedź + notatka na żywo
```

**Kluczowy pomysł:** o przebiegu rozmowy decyduje **kod**, nie AI.

- Kod wie, która faza trwa i ile zostało czasu.
- Kod decyduje, kiedy wypuścić nowe wymaganie.
- AI tylko formułuje zdanie.
- Tablica trafia do AI jako **tekst**, bo modele mylą strzałki na obrazkach.

## 7. Życie sesji

```mermaid
stateDiagram-v2
    [*] --> CREATED
    CREATED --> IN_PROGRESS: Zaczynamy
    IN_PROGRESS --> EVALUATING: Zakończ albo koniec czasu
    IN_PROGRESS --> ABANDONED: pusta sesja
    EVALUATING --> COMPLETED: ocena gotowa
    EVALUATING --> EVALUATION_FAILED: błąd AI
    EVALUATION_FAILED --> EVALUATING: Ponów
```

Wynik liczy **kod**, nie AI: `round((średnia - 1) / 4 * 100)`. AI daje tylko oceny 1-5 dla kryteriów.

## 8. Dane w bazie

```mermaid
erDiagram
    User ||--o{ Session : ma
    Task ||--o{ Session : dotyczy
    Session ||--o{ SessionPhase : ma
    SessionPhase ||--o{ Message : zawiera
    Session ||--o| Evaluation : dostaje
    Evaluation ||--o{ CriterionScore : ma
```

- **PostgreSQL** trzyma wszystko na stałe.
- **Redis** trzyma rzeczy szybkie i tymczasowe: tablicę w trakcie sesji (zapis do bazy co 30 s), cache list (10 minut).

## 9. Bezpieczeństwo w 5 punktach

- Hasła haszowane algorytmem **argon2**.
- Logowanie przez ciasteczko `httpOnly`: JavaScript go nie odczyta.
- Każda trasa wymaga logowania; panel admina wymaga roli `ADMIN`.
- Cudza sesja zwraca 404, żeby nie zdradzać, że istnieje.
- Prisma blokuje SQL injection, React i nagłówek CSP blokują XSS.

## 10. Skąd wiadomo, że działa

```mermaid
flowchart LR
    P[Push na GitHub] --> L[Lint i typy]
    L --> T[Testy: 839]
    T --> D[Docker: cała aplikacja]
    D --> G[Obrazy w GHCR]
```

- 225 testów jednostkowych API, 268 testów frontendu, 346 testów integracyjnych z prawdziwą bazą.
- AI w testach jest atrapą, więc testy są szybkie i powtarzalne.
- Prawdziwe AI sprawdzone osobno: 10 sesji w próbie T24.

## Plan nauki

- [ ] Uruchom aplikację: `docker compose up --build`, otwórz http://localhost:8080 (5 min)
- [ ] Przejdź jedną sesję System Design do wyniku (10 min)
- [ ] Przeczytaj `apps/api/src/harness/board-translator.ts`: tak AI "widzi" tablicę (10 min)
- [ ] Przeczytaj `apps/api/src/evaluation/score.ts`: tak liczy się wynik (2 min)
- [ ] Przejrzyj `docs/defense/questions.md` przed obroną (20 min)
