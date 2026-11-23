# ProductLab: opis produktu

Autor: Antoni Kwiatek (s203548). Przedmiot: Programowanie w Internecie.

Ten plik jest źródłem prawdy o tym, CO budujemy. O tym, JAK budujemy, mówi [architecture.md](architecture.md).

## Cel

ProductLab to platforma internetowa do przygotowania się do rozmów rekrutacyjnych. Obsługuje 4 rodzaje rozmów:

| Rodzaj rozmowy | Identyfikator w kodzie |
|---|---|
| Product Sense | `PRODUCT_SENSE` |
| Product Decomposition | `PRODUCT_DECOMPOSITION` |
| System Design | `SYSTEM_DESIGN` |
| Business Case | `BUSINESS_CASE` |

## Przebieg sesji

1. Użytkownik loguje się.
2. Użytkownik wybiera rodzaj rozmowy i poziom trudności.
3. Użytkownik otrzymuje zadanie.
4. Użytkownik rozwiązuje zadanie na interaktywnym whiteboardzie. Tworzy diagramy, notatki i połączenia między elementami.
5. Agent AI analizuje zmiany na tablicy i przebieg rozmowy. Agent sam zadaje pytania, ocenia decyzje i wprowadza nowe wymagania techniczne lub biznesowe.
6. Użytkownik odpowiada tekstem lub głosem. ElevenLabs zamienia mowę na tekst i odczytuje odpowiedzi agenta.
7. Po zakończeniu sesji system generuje ocenę z informacją zwrotną.
8. System zapisuje zadanie, diagram, historię rozmowy i wynik. Użytkownik może śledzić swoje postępy.

## Zakres funkcjonalny

| ID | Funkcja | Opis |
|---|---|---|
| F1 | Konto i logowanie | Dostęp do sesji tylko po zalogowaniu. |
| F2 | Konfiguracja sesji | Wybór rodzaju rozmowy i poziomu trudności. |
| F3 | Zadanie | Użytkownik dostaje zadanie zgodne z wyborem z F2. |
| F4 | Whiteboard | Diagramy, notatki, połączenia między elementami. |
| F5 | Agent AI | Analiza tablicy i rozmowy, proaktywne pytania, ocena decyzji, nowe wymagania w trakcie sesji. |
| F6 | Rozmowa tekstowa i głosowa | Odpowiedzi tekstem lub głosem. Rozpoznawanie i synteza mowy przez ElevenLabs. |
| F7 | Ocena sesji | Ocena z informacją zwrotną po zakończeniu sesji. |
| F8 | Historia i postępy | Zapis zadań, diagramów, rozmów i wyników. Widok postępów. |

Każda funkcja dostaje własną specyfikację w [specs/](specs/README.md) przed implementacją.

## Słownik

| Pojęcie | Znaczenie |
|---|---|
| Sesja | Jedna rozmowa rekrutacyjna użytkownika z agentem, od otrzymania zadania do oceny. |
| Zadanie | Treść problemu do rozwiązania w sesji. |
| Tablica (whiteboard) | Obszar roboczy z elementami i połączeniami. |
| Agent | Rozmówca AI oparty na OpenAI API. Pełni rolę rekrutera. |
| Ocena | Wynik sesji z informacją zwrotną. |

## Otwarte decyzje produktowe

Opis projektu nie rozstrzyga poniższych punktów. Nie zakładaj odpowiedzi. Rozstrzygnij je w specyfikacji danej funkcji i przenieś wynik do tego pliku.

- Lista poziomów trudności.
- Metoda logowania (e-mail i hasło, OAuth, inna).
- Źródło zadań (gotowa baza zadań czy generowanie przez LLM).
- Kryteria i skala oceny dla każdego rodzaju rozmowy.
- Język interfejsu i język rozmowy z agentem.
- Warunek zakończenia sesji (limit czasu, decyzja użytkownika, decyzja agenta).
