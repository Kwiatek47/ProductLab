# ProductLab

Platforma internetowa do przygotowania się do rozmów rekrutacyjnych. Użytkownik rozwiązuje zadanie na whiteboardzie, a agent AI prowadzi rozmowę i ocenia sesję. Projekt zaliczeniowy z przedmiotu Programowanie w Internecie. Autor i jedyny decydent: Antoni Kwiatek.

## Kontekst

Dwa poniższe pliki ładują się w każdej sesji. Są źródłem prawdy. Nie powtarzaj ich treści w tym pliku.

- Co budujemy: @docs/product.md
- Jak budujemy: @docs/architecture.md

Pozostałe dokumenty czytaj wtedy, gdy są potrzebne:

- `docs/specs/README.md`: zasady pisania specyfikacji. Szablon: `docs/specs/_template.md`.
- `docs/plans/README.md`: zasady pisania planów implementacji.
- `.claude/README.md`: opis konfiguracji Claude Code w tym repozytorium.

## Polecenia

Kod aplikacji jeszcze nie istnieje, więc nie ma poleceń. Nie zgaduj ich. Po scaffoldingu `apps/web` i `apps/api` wpisz tu dokładne polecenia i usuń to zdanie.

| Cel | Polecenie |
|---|---|
| Instalacja zależności | do uzupełnienia |
| Uruchomienie lokalne (web, api, baza) | do uzupełnienia |
| Testy | do uzupełnienia |
| Pojedynczy test | do uzupełnienia |
| Typecheck | do uzupełnienia |
| Lint | do uzupełnienia |
| Migracja Prisma | do uzupełnienia |

## Sposób pracy

1. Nie implementuj funkcji, która nie ma specyfikacji o statusie `approved` w `docs/specs/`. Najpierw napisz specyfikację według `docs/specs/README.md`. Poprawki błędów i zmiany konfiguracji nie wymagają specyfikacji.
2. Specyfikacje zapisuj tylko w `docs/specs/`, a plany tylko w `docs/plans/`. Dotyczy to także sytuacji, gdy skill lub plugin proponuje inną lokalizację.
3. Punkty z sekcji "Otwarte decyzje" w `docs/product.md` i `docs/architecture.md` rozstrzyga autor. Zapytaj go. Po decyzji usuń punkt z listy i zapisz wynik w tym samym pliku.
4. Po każdej zmianie w kodzie uruchom testy, typecheck i lint dla zmienionej aplikacji. Pokaż wynik. Nie zgłaszaj pracy jako gotowej bez tego wyniku.
5. Gdy kod zaczyna różnić się od `docs/architecture.md`, popraw dokument w tej samej zmianie.

## Konwencje

- Kod, identyfikatory, komentarze i commity są po angielsku. Dokumenty w `docs/` są po polsku.
- TypeScript działa w trybie `strict`. Nie używaj `any`.
- Commity mają format Conventional Commits, na przykład `feat(api): add session gateway`.
- Reguły dla `apps/web` i `apps/api` są w `.claude/rules/`. Ładują się same przy pracy z plikami z tych katalogów.

## Utrzymanie tego pliku

Ten plik ma mieć mniej niż 200 linii. Dopisuj tu tylko to, czego nie widać w kodzie. Gdy autor poprawia to samo zachowanie drugi raz, dopisz regułę: ogólną tutaj, a dotyczącą jednego katalogu w `.claude/rules/`.
