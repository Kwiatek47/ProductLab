# Specyfikacje

Każda funkcja ma specyfikację przed implementacją. Specyfikacja mówi, CO ma powstać i jak sprawdzić, że działa. Plan implementacji mówi, JAK to zbudować, i leży w [../plans/](../plans/).

## Zasady

1. Jedna funkcja to jeden plik: `docs/specs/NNN-krotka-nazwa.md`. `NNN` to kolejny numer od `001`. Nazwa jest po angielsku, małymi literami, z myślnikami. Przykład: `001-auth.md`.
2. Nowy plik powstaje jako kopia [_template.md](_template.md).
3. Plan implementacji ma ten sam numer i nazwę: `docs/plans/NNN-krotka-nazwa.md`.
4. Kryteria akceptacji muszą być sprawdzalne testem lub konkretnym krokiem ręcznym.
5. Specyfikacja nie zawiera kodu. Może zawierać kontrakty: endpointy, zdarzenia WebSocket, modele danych.
6. Pytania bez odpowiedzi trafiają do sekcji "Otwarte pytania". Implementacja nie zaczyna się, dopóki ta sekcja nie jest pusta.
7. Decyzja, która dotyczy całego projektu, trafia także do [../product.md](../product.md) lub [../architecture.md](../architecture.md).

## Statusy

| Status | Znaczenie |
|---|---|
| `draft` | W trakcie pisania. Nie implementować. |
| `approved` | Zatwierdzona przez autora projektu. Można planować i implementować. |
| `implemented` | Kod spełnia wszystkie kryteria akceptacji. |

Status zmienia na `approved` tylko autor projektu.

## Kolejność pracy

1. Specyfikacja (`draft`), pytania do autora, zatwierdzenie (`approved`).
2. Plan implementacji w `docs/plans/`.
3. Implementacja małymi krokami, z testami.
4. Weryfikacja każdego kryterium akceptacji. Zmiana statusu na `implemented`.

## Lista specyfikacji

| Nr | Funkcja | Status |
|---|---|---|
| | | |
