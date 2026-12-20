# Scenariusz demo

Czas demo: około 6 minut. Pokazuje tylko funkcje sprawdzone w przeglądarce przed obroną (`docs/defense/audit.md`, sekcja "Weryfikacja").

## Przygotowanie (dzień przed obroną)

1. Uruchom aplikację z kluczami w `.env`:

   ```bash
   docker compose up --build -d
   ```

2. Sprawdź, że działa:

   ```bash
   curl -s http://localhost:8080/api/health
   ```

   Oczekiwany wynik: `{"status":"ok","database":"up","redis":"up"}`.

3. Zarejestruj 2 konta w http://localhost:8080:
   - `demo@productlab.local`, imię "Antoni", hasło co najmniej 8 znaków.
   - `admin@productlab.local`, imię "Admin". Ustaw `ADMIN_EMAIL=admin@productlab.local` w `.env` i uruchom `docker compose up -d api`. Po odświeżeniu strony konto ma "Panel admina".
4. Na koncie demo przeprowadź 2 lub 3 krótkie sesje System Design do końca, żeby "Historia" i "Postępy" miały dane. Wystarczy 1 element na tablicy i 2 wiadomości, potem "Zakończ".
5. Otwórz w Chrome 2 karty: http://localhost:8080 (zalogowane konto demo) i to samo w oknie incognito (konto admin).
6. Wyłącz powiadomienia systemowe. Ustaw zoom przeglądarki na 125%, żeby tekst był czytelny na rzutniku.
7. Otwórz `docs/defense/screenshots/` w Finderze. To jest wariant awaryjny.

## Przebieg

| Czas | Co robię | Co pokazuję | Co mówię | Oczekiwany rezultat |
|---|---|---|---|---|
| 0:00 | Strona główna konta demo, zakładka "Zadania" | Lista zadań z trybem, poziomem, statusem i najlepszym wynikiem; filtry | "Użytkownik wybiera zadanie z katalogu albo losuje je w Szybkim starcie." | Lista zadań widoczna, filtr "System Design" zawęża listę bez przeładowania |
| 0:30 | Klikam zadanie "4. Rezerwacja wizyt u lekarza" (System Design, Mid). W oknie zostawiam język polski i włączone notatki, klikam "Rozpocznij sesję" | Okno zadania, potem brief: treść zadania, fazy z limitem czasu | "Poziom wynika z zadania. Sesja ma fazy; System Design ma jedną fazę na 15 minut." | Brief z treścią zadania i przyciskiem "Zaczynamy" |
| 1:00 | "Zaczynamy". Gdy agent skończy mówić, klikam ikonę głośnika nad rozmową | Pierwsze pytanie agenta (tekst i głos), zegar | "Agent zaczyna rozmowę i czyta ją głosem. Wyłączam głos, żeby nie przeszkadzał. Zegar liczy czas na serwerze." | Pytanie agenta w ciągu kilku sekund; ikona głośnika przekreślona |
| 1:20 | Klikam w palecie Klient, Serwis, Baza danych; przeciągam strzałki od kropki do kropki: Klient → Serwis → Baza danych | Tablica z paletą fazy System Design | "Tablica wysyła zmiany przez WebSocket. Agent dostaje ją jako tekst." | 3 elementy i 2 strzałki widoczne |
| 2:00 | Piszę: "Pacjent korzysta z aplikacji mobilnej. Rezerwacje idą przez API do PostgreSQL. Dostępność terminów trzymam w cache Redis, bo jest czytana najczęściej." Enter | Odpowiedź agenta, notatka w "Notatki na żywo" | "Agent zadaje pytanie uzupełniające i zapisuje krótką notatkę." | Odpowiedź w około 3 s, nowa notatka w panelu |
| 2:40 | Odświeżam stronę (F5) | Sesja wraca: tablica, rozmowa, zegar | "Stan sesji jest w Redis, więc odświeżenie niczego nie gubi. Zegar dalej biegnie." | Ta sama tablica i rozmowa po odświeżeniu |
| 3:00 | Odpisuję: "Rezerwacja zapisuje się w transakcji z unikalnym indeksem na lekarza i termin. Druga próba dostaje błąd i komunikat, że termin jest zajęty." | Kolejne pytanie i druga notatka; lista "Nowe wymagania" | "Plan wywiadu wypuszcza nowe wymaganie z ukrytych notatek zadania w trakcie sesji. W krótkim demo może się jeszcze nie pojawić." | Odpowiedź agenta w kilka sekund; nowa notatka w panelu |
| 3:30 | "Zakończ", potwierdzam "Zakończ i oceń" | Stan "Oceniamy Twoją sesję", potem wynik | "Ocena to osobne wywołanie AI z rubryką. Wynik 0 do 100 liczy kod." | Po 5 do 15 s wynik (w próbie 12 s): ocena ogólna, 3 kryteria z uzasadnieniem, mocne strony, do poprawy |
| 4:15 | "Wróć na stronę główną", zakładki "Historia" i "Postępy" | Nowa sesja w historii; wykres kryteriów | "Historia i postępy liczą się z wyników. Postępy są w cache Redis, unieważnianym po nowym wyniku." | Sesja na górze historii z wynikiem "NN/100"; wykres z nowym punktem |
| 4:45 | DevTools, tryb urządzenia, iPhone (375 px) | Strona główna i szczegóły sesji na telefonie | "Na telefonie wszystko oprócz edycji tablicy działa w pełni. Tablica jest tylko do podglądu." | Brak poziomego przewijania; tablica z notą "Na telefonie tablica jest tylko do podglądu." |
| 5:15 | Karta admina: "Panel admina", "Nowe zadanie", klikam "Zapisz" z pustym formularzem, potem wypełniam i zapisuję | Komunikaty walidacji przy polach, potem komunikat "Zapisano zadanie." | "Walidacja działa w przeglądarce i na serwerze, z tymi samymi regułami." | 6 komunikatów przy pustych polach; po zapisie "Zapisano zadanie.", licznik "Aktywne zadania" rośnie o 1 |
| 5:45 | DevTools, zakładka Network, odpowiedź na `/` | Nagłówki `Content-Security-Policy`, `content-encoding: gzip` na pliku JS | "nginx dodaje nagłówki bezpieczeństwa i kompresję." | Nagłówki widoczne |

Nie pokazuj na żywo mówienia do mikrofonu: test z prawdziwym mikrofonem po polsku (006/A7) nie został wykonany.

## Polecenia pomocnicze

Klucze w cache Redis (dowód cachowania):

```bash
docker compose exec redis redis-cli --scan --pattern 'cache:*'
```

Testy (jeśli prowadzący chce je zobaczyć):

```bash
pnpm test
```

## Wariant awaryjny

| Problem | Co robię |
|---|---|
| OpenAI nie odpowiada albo brak internetu | Uruchamiam API bez klucza: `OPENAI_API_KEY= docker compose up -d --wait api` (około 20 s). Powrót do kluczy: `docker compose up -d --wait api`. Agent zadaje stałe pytanie, ocena to stały wynik 50/100 oznaczony jako offline. Mówię wprost, że to tryb offline. Cały przepływ (tablica, rozmowa, koniec, wynik, historia) działa tak samo. |
| Docker nie startuje | Pokazuję zrzuty ekranu z `docs/defense/screenshots/` (telefon, tablet, desktop; `desktop-session-live.jpg` to sesja na żywo z prawdziwym AI) i transkrypcje prawdziwych sesji z `docs/plans/trials/2026-11-25-T24-transcripts.md`. |
| Ocena trwa dłużej niż 30 s | Przechodzę do "Historia": status "Oceniamy" odświeża się sam co 10 s. W tym czasie pokazuję wcześniejszą ukończoną sesję. |
| Ocena się nie udała | W historii klikam "Ponów". To jest funkcja, nie błąd: pokazuje obsługę awarii AI. |
| Logowanie nie działa | Sprawdzam adres: musi być `http://localhost:8080`, nie adres IP. Ciasteczko ma flagę `Secure`. |
