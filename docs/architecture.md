# ProductLab: architektura

Ten plik jest źródłem prawdy o tym, JAK budujemy. O tym, CO budujemy, mówi [product.md](product.md).

Stan na 2026-11-23: repozytorium nie zawiera jeszcze kodu. Sekcje oznaczone "plan" opisują stan docelowy. Zaktualizuj ten plik, gdy kod zacznie się od niego różnić.

## Stack (ustalony)

| Warstwa | Technologia |
|---|---|
| Frontend | React.js (TypeScript), React Flow, Tailwind CSS |
| Backend | Node.js (NestJS), WebSocket |
| Baza danych | PostgreSQL, Redis |
| ORM | Prisma |
| CI/CD | GitHub Actions, Docker |
| LLM | OpenAI API |
| Głos | ElevenLabs (rozpoznawanie i synteza mowy) |

Nie dodawaj technologii spoza tej tabeli bez zgody autora. Stack jest częścią zgłoszonego tematu projektu.

## Układ repozytorium (plan)

```
apps/
  web/        frontend: React, React Flow, Tailwind CSS
  api/        backend: NestJS, WebSocket, Prisma
docs/         opis produktu, architektura, specyfikacje, plany
.claude/      konfiguracja Claude Code
.github/      workflowy GitHub Actions
```

## Odpowiedzialności komponentów

| Komponent | Odpowiedzialność |
|---|---|
| `apps/web` | Interfejs użytkownika. Whiteboard na React Flow. Czat tekstowy i głosowy. Widok historii i postępów. |
| `apps/api` | Logowanie, sesje, zadania, zapis danych. Brama WebSocket dla sesji na żywo. Wywołania OpenAI i ElevenLabs. |
| PostgreSQL | Dane trwałe: użytkownicy, zadania, sesje, stan tablicy, historia rozmów, oceny. |
| Redis | Rola do ustalenia (patrz "Otwarte decyzje techniczne"). |
| OpenAI API | Agent: pytania, ocena decyzji, nowe wymagania, ocena końcowa. |
| ElevenLabs | Zamiana mowy na tekst i tekstu na mowę. |

## Przepływ danych w sesji (plan)

1. `web` wysyła do `api` zmiany na tablicy i wiadomości użytkownika przez WebSocket.
2. `api` łączy stan tablicy z historią rozmowy i wysyła je do OpenAI API.
3. `api` odsyła odpowiedź agenta do `web` przez WebSocket.
4. Głos użytkownika trafia do ElevenLabs i wraca jako tekst. Dalej jest traktowany jak wiadomość tekstowa.
5. Odpowiedź agenta trafia do ElevenLabs i wraca jako dźwięk odtwarzany w `web`.
6. Po zakończeniu sesji `api` generuje ocenę przez OpenAI API i zapisuje ją w PostgreSQL.

## Zasady stałe

- Klucze OpenAI i ElevenLabs istnieją tylko w `api`. Przeglądarka nigdy ich nie otrzymuje.
- Tylko `api` ma dostęp do PostgreSQL i Redis.
- Dostęp do bazy odbywa się tylko przez Prisma. Zmiany schematu odbywają się tylko przez migracje Prisma.
- Sekrety są w zmiennych środowiskowych. Plik `.env` nie trafia do repozytorium. Plik `.env.example` zawiera listę zmiennych bez wartości.

## Wstępny model domeny (plan)

Encje wynikające z opisu projektu: `User`, `Task`, `Session`, stan tablicy, wiadomość rozmowy, `Evaluation`. Pola i relacje ustala specyfikacja danej funkcji oraz `schema.prisma`.

## Otwarte decyzje techniczne

Opis projektu nie rozstrzyga poniższych punktów. Nie zakładaj odpowiedzi. Zapisz decyzję w tym pliku, gdy zapadnie.

- Menedżer pakietów i narzędzie monorepo.
- Rola Redis (kandydaci: stan aktywnej sesji, adapter WebSocket, kolejka zdarzeń tablicy, cache).
- Biblioteka WebSocket w NestJS (Socket.IO lub `ws`).
- Mechanizm uwierzytelniania i przechowywania sesji logowania.
- Format zapisu stanu tablicy i sposób przekazywania zmian do agenta (pełny stan czy różnice).
- Droga dźwięku: przez `api` czy bezpośrednio z przeglądarki do ElevenLabs z tokenem krótkotrwałym.
- Modele OpenAI i ElevenLabs.
- Frameworki testów dla `web` i `api`.
- Środowisko docelowe wdrożenia.
