# Konfiguracja Claude Code

Ten plik jest dla ludzi. Claude Code nie ładuje go automatycznie.

Zasady zostały sprawdzone w oficjalnej dokumentacji (code.claude.com/docs) dnia 2026-11-23.

## Co gdzie leży

| Ścieżka | Rola | Kiedy się ładuje |
|---|---|---|
| `CLAUDE.md` (katalog główny) | Kontekst projektu i zasady pracy. | W każdej sesji. |
| `docs/product.md`, `docs/architecture.md` | Opis produktu i architektury. Importowane z `CLAUDE.md` składnią `@ścieżka`. | W każdej sesji. |
| `.claude/rules/*.md` | Reguły dla części repozytorium. Pole `paths` w frontmatter określa zakres. | Gdy Claude czyta lub edytuje pasujący plik. Reguła bez `paths` ładuje się w każdej sesji. |
| `.claude/skills/<nazwa>/SKILL.md` | Skille: powtarzalne procedury wywoływane przez `/nazwa` lub przez Claude. | Opis w każdej sesji, treść po wywołaniu. |
| `.claude/settings.json` | Uprawnienia wspólne dla projektu. Obecnie blokuje odczyt plików `.env` i `.env.local`. | W każdej sesji. |
| `.claude/settings.local.json` | Ustawienia prywatne. Plik jest w `.gitignore`. | W każdej sesji. |
| `CLAUDE.local.md` | Prywatne notatki do kontekstu. Plik jest w `.gitignore`. | W każdej sesji. |
| `docs/specs/`, `docs/plans/` | Specyfikacje i plany implementacji. | Na żądanie. |

## Jak dodać skill

Katalog `.claude/skills/` jest pusty celowo. Skill dodaj wtedy, gdy ta sama procedura powtarza się po raz trzeci. Przykłady: dodanie modułu NestJS, dodanie migracji Prisma, dodanie typu węzła React Flow.

1. Utwórz `.claude/skills/<nazwa>/SKILL.md`. Nazwa katalogu jest nazwą skilla.
2. Wpisz frontmatter i instrukcję:

   ```markdown
   ---
   description: Co robi skill i kiedy go użyć. Claude wybiera skill na podstawie tego opisu.
   ---

   Kroki procedury, w trybie rozkazującym.
   ```

3. Dla procedury ze skutkami ubocznymi (deploy, migracja na wspólnej bazie) dodaj `disable-model-invocation: true`. Wtedy skill uruchamia tylko użytkownik.
4. `SKILL.md` ma mieć mniej niż 500 linii. Dłuższy materiał umieść w osobnych plikach w tym samym katalogu i podaj do nich link w `SKILL.md`.
5. Sprawdź poleceniem `/skills`, czy skill jest widoczny.

Nie twórz luźnych plików bezpośrednio w `.claude/skills/`. Dokumentacja opisuje tylko układ "jeden katalog na skill". Wyjątkiem jest `.gitkeep`, który utrzymuje pusty katalog w repozytorium. Usuń go po dodaniu pierwszego skilla.

## Jak dodać regułę

Utwórz `.claude/rules/<nazwa>.md`:

```markdown
---
paths:
  - "apps/api/src/sessions/**"
---

- Treść reguły.
```

## Zasady utrzymania

- `CLAUDE.md` ma mieć mniej niż 200 linii.
- Zakaz bez wyjątków zapisuj jako regułę `deny` w `settings.json` lub jako hook. Tekst w `CLAUDE.md` jest tylko wskazówką.
- Nową sesję zaczynaj dla każdego nowego zadania. Specyfikację pisz w jednej sesji, a implementację rób w następnej.
