# T24 trial transcripts (2026-11-25)

Conversations of the 10 trial sessions with real AI (ticket T24). The candidate is a script. Voice answers in sessions 3, 7 and 10 are agent audio sent back as recordings, so their text repeats agent questions. Sessions 7 to 9 are the runs after the phase change fix.

## Session 1: SYSTEM_DESIGN, JUNIOR, PL, task "Skracacz linków"

- **Agent:** Cześć! Jakie główne komponenty zaproponujesz i jak będą ze sobą współpracować?
- **Agent:** Jak wygenerujesz krótki kod, żeby jednoznacznie wskazywał na oryginalny adres?
- **Candidate:** Zacznę od wymagań. Użytkownik wkleja długi URL i dostaje krótki kod. Większość ruchu to przekierowania, więc odczytów jest około 100 razy więcej niż zapisów.
- **Agent:** Dzięki, to ważna informacja o obciążeniu. Jak uwzględnisz przewagę odczytów w projekcie przekierowań?
- **Agent:** Jaką warstwę cache lub bazę danych rozważysz dla częstych przekierowań?
- **Candidate:** Kod generuję jako 7 znaków base62 z licznika, więc nie ma kolizji. Mapowanie kod do URL trzymam w bazie klucz-wartość, a popularne kody w cache Redis.
- **Agent:** Jak będzie wyglądał przepływ przekierowania od kliknięcia krótkiego linku do otwarcia oryginalnego URL-a?
- **Agent:** Możesz opisać, co robi serwis po otrzymaniu krótkiego kodu?
- **Candidate:** Przekierowanie to odczyt z cache, a przy braku z bazy, potem odpowiedź 301 lub 302. Wybrałbym 302, żeby liczyć kliknięcia.
- **Agent:** Dobrze, 302 pozwoli Ci mierzyć kliknięcia. Co zwróci serwis, jeśli kodu nie ma ani w cache, ani w bazie?
- **Agent:** Jak zapewnisz unikalność kodów, gdy działa kilka instancji serwisu?
- **Candidate:** Przy wygasaniu dodam pole last_access i zadanie, które raz dziennie usuwa linki starsze niż 30 dni bez kliknięć.
- **Agent:** Dobrze, dodałeś datę ostatniego użycia i okresowe usuwanie nieaktywnych linków. Nowe wymaganie: firma chce własne, czytelne aliasy, na przykład /promocja. Jest teraz na liście obok tablicy. Jak zmieni to Twoje rozwiązanie?

Released requirements: Firma chce własne, czytelne aliasy, na przykład /promocja.

Result: 42/100.
- Komponenty i odpowiedzialności: 4/5. Tablica jasno rozdziela role przeglądarki, serwisu, bazy klucz–wartość i Redisa, a kandydat opisał generowanie kodu z licznika oraz przekierowanie 302. Nie określił jednak odpowiedzi dla nieznanego kodu ani momentu uzupełniania pamięci podręcznej.
- Skalowanie: 3/5. Kandydat założył około 100 razy więcej odczytów niż zapisów i zaproponował Redis dla popularnych kodów. Nie wyjaśnił, jak kilka instancji będzie przydzielać unikalne wartości licznika ani jak aktualizować pole ostatniego użycia bez zapisu przy każdym kliknięciu.
- Reakcja na nowe wymagania: 1/5. W rozmowie ani na końcowej tablicy nie ma reakcji kandydata na wymaganie własnych aliasów, takich jak /promocja.
- Strengths: Kandydat dobrał bazę klucz–wartość do wyszukiwania oryginalnego adresu po krótkim kodzie.; Powiązał przewagę odczytów z użyciem Redisa dla popularnych kodów i wskazał bazę jako źródło danych przy braku wpisu w pamięci podręcznej.; Uzasadnił wybór przekierowania 302 chęcią zliczania kliknięć.
- To improve: Domknij przepływ przekierowania: wskaż, kiedy uzupełniasz Redis i że zwracasz 404, gdy kodu nie ma również w bazie.; Wyjaśnij, jak wiele instancji serwisu przydzieli unikalne wartości licznika, na przykład za pomocą atomowej sekwencji w bazie.; Pokaż, jak zapisać alias /promocja jako klucz w istniejącym mapowaniu i odrzucić próbę zajęcia klucza używanego już przez inny alias lub wygenerowany kod.

## Session 2: SYSTEM_DESIGN, MID, EN, task "Rezerwacja wizyt u lekarza"

- **Agent:** Hi! What main components would you include in a system that lets patients find and book doctors’ appointments?
- **Agent:** How would you represent a doctor’s available appointment slots?
- **Candidate:** The two main flows are: a patient searches free slots and books one. Searches are much more frequent than bookings.
- **Agent:** How would you represent available slots so frequent searches stay fast?
- **Agent:** What would you store to represent a doctor’s available slots?
- **Candidate:** I keep slots in PostgreSQL per doctor. A booking is a transaction with a unique index on the slot, so two patients cannot book the same slot.
- **Agent:** Good—your unique index protects against double booking. How does the reminder queue send patients their reminders?
- **Agent:** A new requirement is now listed next to the board: clinics send appointment slots from another system every 5 minutes. How would your design handle this feed?
- **Candidate:** OK, I will handle the new requirement: Przychodnie z innego systemu przysyłają swoje terminy co 5 minut.. I will change the design to support it and add it to the board.
- **Agent:** Which component will receive the clinic feed, and how will it update slots without overwriting a patient’s booking?
- **Candidate:** Free slots for the next days live in a cache, invalidated after each booking. Reminders go through a queue to a separate SMS worker.
- **Agent:** How would the clinic feed update PostgreSQL without overwriting a slot that a patient has already booked?
- **Agent:** How would you make the clinic feed safe to retry if the same update arrives more than once?
- **Candidate:** For slots from the other clinic system every 5 minutes, I would run an import that compares slot versions and never overwrites booked slots.
- **Agent:** How would your import handle an older slot update arriving after a newer version?

Released requirements: Przychodnie z innego systemu przysyłają swoje terminy co 5 minut.

Result: 33/100.
- Komponenty i odpowiedzialności: 3/5. The board connects the patient app, booking service, PostgreSQL, cache, and reminder queue, and the candidate explains transactional booking and names an SMS worker; the slot search model and reminder scheduling remain underspecified.
- Skalowanie: 2/5. The candidate recognizes that searches outnumber bookings and proposes caching near-term availability, but does not explain search indexes, cache keys, or how the cache is refreshed under load.
- Reakcja na nowe wymagania: 2/5. The candidate proposes comparing versions and protecting booked slots, but does not add an ingestion component to the board or define how duplicate deliveries, out-of-order updates, and concurrent bookings are handled.
- Strengths: The candidate distinguishes the search-heavy read path from the less frequent booking path.; A PostgreSQL transaction and a uniqueness constraint on the booked slot put double-booking prevention in the database.; A reminder queue and a separate SMS worker keep message delivery off the booking request path.
- To improve: Define the slot fields and search indexes, then explain how availability is queried on a cache miss and refreshed after bookings or imports.; Specify when reminder jobs are scheduled and how they are reliably enqueued after a booking commits.; Add the clinic importer to the board and define a transactional update rule that uses a stable external slot ID, ignores duplicate or older versions, and cannot overwrite a concurrent booking.

## Session 3: SYSTEM_DESIGN, SENIOR, PL, task "Czat dla zespołów"

- **Agent:** Dzień dobry! Jakie główne komponenty zaprojektował(a)byś dla czatu i jak przepływałaby przez nie wiadomość?
- **Agent:** Od czego zacząłbyś projekt: jakie komponenty obsłużą wysłanie wiadomości i jej dostarczenie odbiorcom?
- **Candidate:** Zakładam 10 milionów użytkowników, kanały do kilku tysięcy osób i wiadomości bezpośrednie. Kluczowe są niskie opóźnienia i kolejność wiadomości w kanale.
- **Agent:** Przy takim wolumenie i wymaganiu kolejności, jak zapewnisz dostarczanie wiadomości w czasie rzeczywistym do członków kanału?
- **Agent:** Jak zaprojektujesz trwały zapis wiadomości i ich fan-out do członków kanału, zachowując kolejność?
- **Candidate (voice):** Przy takim wolumenie i wymaganiu kolejności, jak zapewnisz dostarczanie wiadomości w czasie rzeczywistym do członków kanału?
- **Agent:** Jak wiadomość po zapisie dociera w czasie rzeczywistym przez Gateway WebSocket do właściwych klientów?
- **Agent:** Wróć proszę do przepływu wiadomości. Nowy wymóg: „Wiadomości muszą być dostarczone w tej samej kolejności wszystkim członkom kanału.” Jest już na liście obok tablicy — jak zmienia Twoje rozwiązanie?
- **Candidate:** Dobrze, uwzględnię nowe wymaganie: Wiadomości muszą być dostarczone w tej samej kolejności wszystkim członkom kanału.. Zmienię projekt tak, żeby to obsłużyć, i dopiszę to na tablicy.
- **Agent:** Jaki mechanizm nada każdej wiadomości w kanale wspólną kolejność i zapewni dostarczenie fan-out do wszystkich członków zgodnie z nią?
- **Candidate (voice):** Jak zaprojektujesz trwały zapis wiadomości i ich fan-out do członków kanału, zachowując kolejność?
- **Agent:** Jak partycjonujesz kolejkę po kanale, by zachować wspólną kolejność wiadomości i zasilać nią zapis oraz fan-out?
- **Agent:** Jak rozsyłasz wiadomości z kolejki do wszystkich członków kanału, zachowując ich kolejność?
- **Candidate (voice):** Od czego zacząłbyś projekt? Jakie komponenty obsłużą wysłanie wiadomości i jej dostarczenie odbiorcom?
- **Agent:** Widzę już serwis wiadomości, bazę i Gateway WebSocket. Jak serwis rozgłosi wiadomość do wszystkich członków kanału w tej samej kolejności?

Released requirements: Wiadomości muszą być dostarczone w tej samej kolejności wszystkim członkom kanału.

Result: 17/100.
- Komponenty i odpowiedzialności: 2/5. Tablica pokazuje serwis wiadomości zapisujący dane w Cassandrze i wysyłający je do bramy WebSocket, ale nie pokazuje połączenia bramy z klientami, odbiorcy zdarzeń z kolejki ani sposobu ustalania odbiorców kanału i wiadomości bezpośrednich.
- Skalowanie: 2/5. Kandydat przyjął 10 mln użytkowników i kanały liczące do kilku tysięcy osób, lecz nie przełożył tych założeń na liczbę jednoczesnych połączeń, przepustowość, podział obciążenia ani obsługę szczególnie aktywnych kanałów.
- Reakcja na nowe wymagania: 1/5. Kandydat potwierdził wymóg wspólnej kolejności i zapowiedział zmianę, ale ani w odpowiedziach, ani na tablicy nie pokazał mechanizmu nadawania kolejności wiadomościom w kanale i zachowania jej podczas rozsyłania.
- Strengths: Kandydat podał konkretne założenia skali: 10 mln użytkowników i kanały liczące do kilku tysięcy osób.; Już na początku wskazał niskie opóźnienia i kolejność wiadomości w kanale jako istotne wymagania.; Na tablicy oddzielił obsługę żądań HTTP, trwały zapis wiadomości i dostarczanie przez WebSocket, a obecność użytkowników ujął jako osobny element.
- To improve: Pokaż pełną drogę wiadomości od nadawcy do odbiorców, wskazując, kto odczytuje zdarzenia z kolejki, ustala członkostwo w kanale i kieruje wiadomości do właściwych połączeń WebSocket.; Określ, gdzie wiadomość otrzymuje numer w obrębie kanału i jak odbiorcy zachowują tę kolejność przy ponowieniach, brakujących wiadomościach i ponownym połączeniu.; Oszacuj liczbę równoczesnych połączeń oraz obciążenie rozsyłaniem i wyjaśnij, jak skalujesz bramy WebSocket oraz jakie ograniczenia wspólna kolejność nakłada na obsługę najaktywniejszych kanałów.

## Session 4: PRODUCT_SENSE, JUNIOR, PL, task "Aplikacja do dzielenia rachunków"

- **Agent:** Cześć! Kto Twoim zdaniem najczęściej korzystałby z takiej aplikacji?
- **Agent:** Możesz zacząć od przykładu: kto dzieliłby wydatki i w jakiej sytuacji?
- **Candidate:** Główni użytkownicy to grupy znajomych na wyjeździe, 3 do 8 osób. Jedna osoba często płaci za wszystkich i potem trudno to policzyć.
- **Agent:** Rozumiem — jedna osoba płaci, a później trudno ustalić rozliczenia. Co w tym problemie jest dla grupy najważniejsze?
- **Agent:** Co powinno być zapisane przy dodawaniu wspólnego wydatku?
- **Candidate:** Problem to nie samo liczenie, tylko niezręczność przypominania o długu. Celem jest szybkie rozliczenie bez kłótni.
- **Agent:** Dobrze zauważasz, że niezręczne przypominanie jest ważną częścią problemu. Nowe wymaganie: „Firma chce zarabiać na aplikacji, ale bez reklam.” Jest teraz na liście obok tablicy. Jak to zmienia Twoje rozwiązanie?
- **Agent:** Co użytkownicy powinni wiedzieć, żeby łatwiej ustalić, kto komu oddaje?
- **Candidate:** Dobrze, uwzględnię nowe wymaganie: Firma chce zarabiać na aplikacji, ale bez reklam.. Zmienię projekt tak, żeby to obsłużyć, i dopiszę to na tablicy.
- **Agent:** Dziękuję. Co powinna pokazywać aplikacja, żeby każdy jasno widział, kto komu i ile powinien oddać?
- **Candidate:** Główna metryka to odsetek grup, które rozliczyły się w ciągu 7 dni od końca wyjazdu. Pomocnicza to czas dodania wydatku.
- **Agent:** To konkretna metryka związana z celem. Co powinna pokazywać aplikacja, żeby każdy widział, komu i ile ma oddać?

Released requirements: Firma chce zarabiać na aplikacji, ale bez reklam.

Result: 67/100.
- Zrozumienie użytkownika: 4/5. Kandydat wskazał konkretną grupę: 3–8 znajomych na wyjeździe, gdzie jedna osoba często płaci za resztę, a późniejsze przypominanie o zwrocie bywa niezręczne.
- Definicja problemu: 3/5. Kandydat nazwał problem niejasnych rozliczeń i cel szybkiego rozliczenia bez kłótni, ale poza dodawaniem wydatku nie zaproponował widoku salda ani sposobu zarabiania bez reklam.
- Metryki sukcesu: 4/5. Odsetek grup rozliczonych w ciągu 7 dni od końca wyjazdu mierzy realizację głównego celu, a czas dodania wydatku uzupełnia ten pomiar; kandydat nie określił jednak, po czym aplikacja pozna, że grupa się rozliczyła.
- Strengths: Kandydat osadził problem w konkretnej sytuacji, w której jedna osoba wykłada pieniądze za grupę znajomych.; Zauważył, że trudność polega nie tylko na obliczeniu kwot, lecz także na niezręczności przypominania o zwrocie.; Jako główną miarę wybrał faktyczne rozliczenie grupy w określonym czasie, a nie samą liczbę dodanych wydatków.
- To improve: Opisz, jakie dane trzeba podać przy dodawaniu wydatku i jak widok salda pokaże każdej osobie, komu i ile ma oddać.; Zaproponuj konkretny model zarabiania bez reklam i wyjaśnij, za co użytkownicy mieliby płacić.; Zdefiniuj moment pełnego rozliczenia grupy, na przykład jako potwierdzenie wszystkich zwrotów w aplikacji.

## Session 5: PRODUCT_SENSE, MID, EN, task "Rezerwacja sal w biurze"

- **Agent:** Hi! Who are the main users of this product, and what problem matters most to them?
- **Agent:** Could you name the main users and the biggest problem each faces?
- **Candidate:** There are two user groups: employees who need a room or a desk, and office managers who care about how the space is used.
- **Agent:** What is the most frustrating problem employees face when trying to find a room or desk?
- **Agent:** Take a moment—what tends to go wrong when an employee needs a room at short notice?
- **Candidate:** The main problem is ghost bookings: rooms are booked but empty, so others cannot find a room. The goal is that booked rooms are really used.
- **Agent:** That clearly connects empty bookings to employees being unable to find a room. A new requirement has been added to the list next to the board: “The company is opening an office in a different time zone.” How does that change your solution?
- **Agent:** How would you make check-in and room availability work well across offices in different time zones?
- **Candidate:** OK, I will handle the new requirement: Firma otwiera biuro w innej strefie czasowej.. I will change the design to support it and add it to the board.
- **Agent:** Good. What should happen to a booking if the employee misses check-in because they misread the office’s local time?
- **Candidate:** My main metric is the share of bookings with a check-in. A guardrail metric is the time to find a free room.
- **Agent:** Good choice of a primary metric and guardrail. How would you make sure check-in is measured consistently across offices in different time zones?

Released requirements: Firma otwiera biuro w innej strefie czasowej.

Result: 50/100.
- Zrozumienie użytkownika: 3/5. The candidate identified employees who need rooms or desks and office managers who care about space usage, but did not distinguish their workflows or describe a desk-specific pain point.
- Definicja problemu: 3/5. The candidate clearly prioritized ghost bookings and explained how they prevent others from finding a free room, but the proposed door check-in did not specify how an unchecked booking would release the room, and the time-zone requirement was only acknowledged.
- Metryki sukcesu: 3/5. The candidate proposed check-in rate as the primary metric and time to find a free room as a guardrail, but did not define eligible bookings, explain how to measure consistently across offices, or distinguish check-in from actual room usage.
- Strengths: Identified employees and office managers as distinct user groups with different needs.; Explained why an empty booked room is a problem: it appears unavailable to employees who need it.; Paired a check-in rate with a guardrail that reflects how quickly employees can find a free room.
- To improve: Describe a concrete employee booking scenario and an office manager's space-management decision, including how desk needs differ from room needs.; Specify the missed-check-in and room-release flow, including how office-local times are displayed and which time zone governs the grace period.; Define which bookings count toward the check-in rate and add a direct room-usage measure to verify that more check-ins correspond to more occupied rooms.

## Session 6: PRODUCT_SENSE, SENIOR, PL, task "Platforma wolontariatu w mieście"

- **Agent:** Dzień dobry! Kim są najważniejsi użytkownicy tej platformy i jaki ich problem warto rozwiązać w pierwszej kolejności?
- **Agent:** Możesz zacząć od jednej strony rynku: co dziś najbardziej utrudnia mieszkańcom znalezienie odpowiedniej okazji do pomocy?
- **Candidate:** To rynek dwustronny: organizacje pozarządowe potrzebują ludzi, a mieszkańcy mają kilka godzin w miesiącu. Bez obu stron platforma nie działa.
- **Agent:** Której stronie trudniej dziś znaleźć odpowiednie dopasowanie i dlaczego?
- **Agent:** Co dziś bardziej utrudnia dopasowanie: brak zaufania czy niezgodność czasu i lokalizacji?
- **Candidate:** Problem mieszkańców to brak krótkich zadań blisko domu, a problem organizacji to brak zaufania i niepojawianie się wolontariuszy.
- **Agent:** Rozróżniasz potrzeby mieszkańców i organizacji. Nowe wymaganie jest teraz na liście obok tablicy: „Urząd miasta chce co kwartał widzieć, ile godzin pomocy przepracowano w każdej dzielnicy.” Jak zmienia ono Twoje rozwiązanie?
- **Agent:** Jak zmierzysz sukces, uwzględniając kwartalne godziny pomocy w każdej dzielnicy oraz aktywację i powroty wolontariuszy?
- **Candidate:** Dobrze, uwzględnię nowe wymaganie: Urząd miasta chce co kwartał widzieć, ile godzin pomocy przepracowano w każdej dzielnicy.. Zmienię projekt tak, żeby to obsłużyć, i dopiszę to na tablicy.
- **Agent:** Jakie wskaźniki pokażą, że wolontariusze zaczynają pomagać i wracają, a godziny można raportować kwartalnie według dzielnic?
- **Candidate:** Główna metryka to liczba przepracowanych godzin pomocy miesięcznie. Do tego aktywacja: odsetek nowych osób, które w 30 dni przyszły na pierwsze zadanie.
- **Agent:** Dobrze, masz metrykę aktywacji. Jak zmierzysz, czy wolontariusze wracają do kolejnych zadań?

Released requirements: Urząd miasta chce co kwartał widzieć, ile godzin pomocy przepracowano w każdej dzielnicy.

Result: 42/100.
- Zrozumienie użytkownika: 3/5. Kandydat rozpoznał obie strony rynku: mieszkańcy szukają krótkich zadań blisko domu, a organizacje potrzebują wolontariuszy, na których mogą polegać. Nie wskazał jednak, po której stronie bariera jest większa ani kogo platforma powinna obsłużyć w pierwszej kolejności.
- Definicja problemu: 3/5. Na tablicy kandydat powiązał brak krótkich, zaufanych zadań z celem zwiększenia liczby godzin pomocy. Dopasowanie według czasu i miejsca odpowiada na problem dostępności, ale nie rozwiązuje kwestii zaufania ani nieobecności wolontariuszy, a wpływ miejskiego raportowania na projekt pozostał na poziomie deklaracji.
- Metryki sukcesu: 2/5. Kandydat podał miesięczną liczbę przepracowanych godzin i zdefiniował aktywację jako odsetek nowych osób, które przyszły na pierwsze zadanie w ciągu 30 dni. Nie zdefiniował wskaźnika powrotów ani zasad potwierdzania godzin i przypisywania ich do dzielnic na potrzeby raportu kwartalnego.
- Strengths: Kandydat trafnie rozpoznał, że platforma potrzebuje zarówno mieszkańców gotowych pomagać, jak i organizacji oferujących zadania.; Dopasowanie według czasu i miejsca odpowiada na konkretne ograniczenia mieszkańców, którzy mają tylko kilka godzin w miesiącu.; Wskaźnik aktywacji mierzy udział w pierwszym zadaniu w określonym czasie, a nie samą rejestrację.
- To improve: Wskaż, którą stronę rynku i którą barierę obsłużysz najpierw, oraz uzasadnij, dlaczego ten wybór powinien zwiększyć liczbę wykonanych zadań bardziej niż pozostałe opcje.; Zaproponuj mechanizm ograniczający nieobecności wolontariuszy i wyjaśnij, jak zmniejszysz ryzyko dla organizacji bez utrudniania pierwszego zgłoszenia.; Zdefiniuj powrót, na przykład jako udział w drugim zadaniu w ciągu 90 dni od pierwszego, oraz określ, kto potwierdza godziny i jak przypisujesz je do dzielnicy w raporcie kwartalnym.

## Session 7: PRODUCT_DECOMPOSITION, JUNIOR, PL, task "Aplikacja do dzielenia rachunków"

- **Agent:** Cześć! Kto Twoim zdaniem najczęściej skorzysta z takiej aplikacji?
- **Agent:** Pomyśl o wspólnym wyjeździe: co w rozliczaniu wydatków bywa dla znajomych najbardziej kłopotliwe?
- **Candidate:** Główni użytkownicy to grupy znajomych na wyjeździe, 3 do 8 osób. Jedna osoba często płaci za wszystkich i potem trudno to policzyć.
- **Agent:** Jaki najważniejszy rezultat powinna dać aplikacja tej grupie po wspólnych wydatkach?
- **Agent:** Możesz zacząć od konkretu: co trzeba zapisać, gdy ktoś płaci za wspólny obiad?
- **Candidate (voice):** Jaki najważniejszy rezultat powinna dać aplikacja tej grupie po wspólnych wydatkach?
- **Agent:** Jasne — co trzeba zapisać przy wspólnym obiedzie, żeby później policzyć rozliczenie?
- **Agent:** Co powinna pokazywać aplikacja, żeby każdy wiedział, komu i ile oddać?
- **Candidate (voice):** Możesz zacząć od konkretu. Co trzeba zapisać, gdy ktoś płaci za wspólny obiad?
- **Agent:** Załóżmy, że jedna osoba zapłaciła za wspólny obiad. Co aplikacja powinna pokazać każdemu, żeby wiedział, komu i ile oddać?
- **Agent:** Czy wystarczy pokazać, ile każda osoba ma oddać, czy ważne jest też wskazanie, komu ma zapłacić?
- **Candidate:** Myślę, że skończyłem tę część. Możemy przejść dalej?
- **Agent:** Proponuję przejść do kolejnej fazy: Projekt interfejsu. Potwierdź ją przyciskiem na ekranie.
- **Agent:** Zaprojektujmy główny przepływ ekranów dla znajomych na wyjeździe: jaki ekran zobaczą jako pierwszy i co powinien pokazywać?
- **Agent:** Po wejściu do grupy, na jakim ekranie uczestnik sprawdzi, komu i ile ma oddać?
- **Candidate:** Pierwszy ekran to lista grup z saldem. Po wejściu w grupę widać wydatki i podsumowanie, kto komu oddaje.
- **Agent:** Jak podsumowanie salda pokaże każdemu jego własne rozliczenie?
- **Agent:** Jakie dwie informacje powinna zobaczyć osoba na ekranie swojego salda?
- **Candidate (voice):** Jaki najważniejszy rezultat powinna dać aplikacja tej grupie po wspólnych wydatkach?
- **Agent:** Wróćmy do salda: co konkretnie zobaczy każda osoba o tym, komu i ile ma oddać?
- **Agent:** Po zapisaniu wydatku dokąd trafia użytkownik — i jak potwierdzić, że wydatek się dodał?
- **Candidate (voice):** Możesz zacząć od konkretu. Co trzeba zapisać, gdy ktoś płaci za wspólny obiad?
- **Agent:** Na ekranie masz kwotę, opis i uczestników wydatku. Po naciśnięciu „Zapisz” dokąd trafia użytkownik i jak poznaje, że wydatek został dodany?
- **Agent:** Podpowiedź: po „Zapisz” użytkownik może wrócić do grupy albo zobaczyć osobne potwierdzenie. Który wariant wybierasz?
- **Candidate:** Myślę, że skończyłem tę część. Możemy przejść dalej?
- **Agent:** Proponuję przejść do fazy Projekt systemu. Potwierdź ją przyciskiem na ekranie.
- **Agent:** W tej fazie zaprojektujemy komponenty systemu i przepływ danych; jakie elementy powinny obsłużyć zapis wydatku i wyliczenie salda?
- **Agent:** Mała podpowiedź: po kliknięciu „Zapisz” dane mogą trafić do API, a potem do bazy. Który element systemu wyliczy saldo?
- **Candidate:** Backend to jeden serwis REST z PostgreSQL. Grupy, członkowie i wydatki to osobne tabele, a saldo liczę z wydatków.
- **Agent:** Co dzieje się od kliknięcia „Zapisz” do pokazania nowego salda?
- **Agent:** Mała podpowiedź: saldo można liczyć przy każdym odczycie albo aktualizować po zapisie. Który wariant wybierzesz i dlaczego?
- **Candidate (voice):** Jaki najważniejszy rezultat powinna dać aplikacja tej grupie po wspólnych wydatkach?
- **Agent:** Jasne, szybkie i uczciwe rozliczenie jest celem. Nowy wymóg: firma chce zarabiać na aplikacji, ale bez reklam. Jest teraz na liście obok tablicy. Jak ten wymóg zmieniłby Twoje rozwiązanie?
- **Agent:** Możesz rozważyć płatny plan jako przykład. Gdzie system sprawdzałby, czy grupa ma aktywną subskrypcję?
- **Candidate:** Dobrze, uwzględnię nowe wymaganie: Firma chce zarabiać na aplikacji, ale bez reklam.. Zmienię projekt tak, żeby to obsłużyć, i dopiszę to na tablicy.
- **Agent:** Jak serwis rozliczeń sprawdzi plan grupy i co będzie dostępne tylko w płatnym planie?
- **Candidate (voice):** Możesz zacząć od konkretu. Co trzeba zapisać, gdy ktoś płaci za wspólny obiad?
- **Agent:** Wróćmy do płatnego planu: jak serwis rozliczeń sprawdzi, czy grupa ma aktywną subskrypcję?

Released requirements: Firma chce zarabiać na aplikacji, ale bez reklam.

Result: 53/100.
- Zrozumienie użytkownika: 4/5. Kandydat wskazał konkretną grupę docelową — od 3 do 8 znajomych na wyjeździe — i opisał typową sytuację, w której jedna osoba płaci za wszystkich, a później trudno ustalić należności.
- Definicja problemu: 4/5. Tablica trafnie definiuje problem jako brak wiedzy o tym, kto komu i ile oddaje, i wiąże go z celem szybkiego i uczciwego rozliczenia; w tej fazie kandydat wskazał jednak tylko szybkie dodawanie wydatku, bez widoku pokazującego wynik rozliczenia.
- Metryki sukcesu: 3/5. Odsetek grup rozliczonych w 7 dni mierzy wynik istotny dla użytkowników, ale kandydat nie określił, od kiedy liczy te 7 dni ani co oznacza, że grupa jest rozliczona.
- Kompletność przepływu: 3/5. Tablica prowadzi od listy grup przez widok wydatków i salda do formularza z kwotą, płatnikiem i uczestnikami, ale nie pokazuje, dokąd użytkownik trafia po zapisie ani jak widzi potwierdzenie i nowe saldo.
- Prostota interfejsu: 4/5. Trzy ekrany mają czytelne nazwy i po jednym głównym przycisku, a saldo i wydatki są dostępne bezpośrednio w widoku grupy; zapis „Saldo: komu oddać” nie pokazuje jednak, jak odbiorca i kwota będą prezentowani razem.
- Komponenty i odpowiedzialności: 3/5. Kandydat rozdzielił aplikację mobilną, serwis rozliczeń i bazę PostgreSQL, wskazał osobne tabele grup, członków i wydatków oraz obliczanie salda z wydatków, ale nie opisał przepływu od zapisu do zwrócenia aktualnego salda.
- Skalowanie: 2/5. Tablica wskazuje pamięć podręczną sald grup, lecz pokazuje tylko jej odczyt, bez wyjaśnienia, kiedy ma odciążać bazę ani jak saldo w niej jest aktualizowane po zapisie wydatku.
- Reakcja na nowe wymagania: 2/5. Kandydat potwierdził wymóg zarabiania bez reklam i zapowiedział zmianę projektu, ale nie zaproponował własnego modelu przychodów ani nie wprowadził żadnej zmiany na tablicy.
- Strengths: Kandydat osadził problem w konkretnej sytuacji małej grupy znajomych, w której jedna osoba wykłada pieniądze za pozostałych.; Kandydat zaproponował krótki układ trzech ekranów z saldem w widoku grupy i formularzem rozróżniającym płatnika od uczestników wydatku.; Kandydat dobrał prostą architekturę początkową z jednym serwisem i relacyjną bazą danych.
- To improve: Zdefiniuj początek siedmiodniowego okresu i zdarzenie, które pozwala uznać grupę za rozliczoną.; Domknij przepływ po zapisie: pokaż potwierdzenie, wróć do grupy i wyświetl zaktualizowane należności z odbiorcą i kwotą, wyjaśniając, jak serwis zapewnia aktualność salda w pamięci podręcznej.; Zaproponuj konkretny model zarabiania bez reklam, wskaż płatną funkcję i zaznacz na tablicy, gdzie system sprawdza uprawnienia do niej.

## Session 8: PRODUCT_DECOMPOSITION, MID, PL, task "Rezerwacja sal w biurze"

- **Agent:** Cześć! Kto będzie korzystać z tego produktu i jaki ich problem z rezerwacją sal lub biurek jest najważniejszy?
- **Agent:** Możesz zacząć od dwóch perspektyw: pracownika i osoby zarządzającej biurem. Która z nich ma dziś pilniejszy problem?
- **Candidate:** Są dwie grupy: pracownicy, którzy szukają sali lub biurka, i office managerowie, którzy dbają o wykorzystanie biura.
- **Agent:** Której grupie i jakiemu problemowi warto nadać priorytet: pracownikom szukającym wolnej sali lub biurka czy office managerom dbającym o wykorzystanie biura?
- **Agent:** Co najbardziej utrudnia pracownikowi znalezienie wolnej sali?
- **Candidate:** Główny problem to puste rezerwacje: sala jest zajęta w kalendarzu, ale nikt z niej nie korzysta. Cel: sale zarezerwowane są naprawdę używane.
- **Agent:** Jak sprawdzisz, czy check-in rzeczywiście zwiększa wykorzystanie sal?
- **Agent:** Jak pomożesz pracownikowi szybko znaleźć wolną salę, gdy jego pierwsza opcja jest zajęta?
- **Candidate:** Główna metryka to odsetek rezerwacji z check-inem. Metryka ochronna to czas znalezienia wolnej sali.
- **Agent:** Dobrze, masz główną metrykę i ochronną. Jaką funkcję dodasz, by pracownik szybko znalazł inną wolną salę?
- **Agent:** Podpowiedź: dostępność w innym biurze albo bliskość sali mogą mieć znaczenie. Jaki czynnik pomógłby pracownikowi wybrać alternatywę?
- **Candidate:** Myślę, że skończyłem tę część. Możemy przejść dalej?
- **Agent:** Proponuję przejść do kolejnej fazy: Projekt interfejsu. Potwierdź to przyciskiem na ekranie.
- **Agent:** Zaprojektujmy główny przepływ ekranów, uwzględniając szukanie wolnej sali i check-in — jaki ekran pracownik zobaczy jako pierwszy i co powinien na nim znaleźć?
- **Agent:** Podpowiedź: wyniki mogą pokazywać wolne sale w wybranym biurze i czasie. Co powinien zobaczyć pracownik przy każdej sali?
- **Candidate:** Pierwszy ekran to mapa piętra z legendą: wolne, zajęte i moje. Wybór biura i piętra jest na górze.
- **Agent:** Mapa i legenda pomagają zorientować się w dostępności. Jak pracownik wybierze wolną salę i sprawdzi, czy pasuje do jego spotkania?
- **Agent:** Jaki jeden szczegół przy wolnej sali pomoże szybko ocenić, czy pasuje do spotkania?
- **Candidate:** Po kliknięciu sali widać pojemność, sprzęt i wolne godziny, a przycisk rezerwuje najbliższy wolny termin.
- **Agent:** Pojemność, sprzęt i wolne godziny pomagają ocenić salę przed rezerwacją. Co zobaczy pracownik, jeśli w wybranym biurze i czasie nie ma wolnej sali?
- **Agent:** Jak pracownik zmieni biuro lub godzinę na mapie, jeśli nie znajdzie wolnej sali?
- **Candidate:** Ekran check-in otwiera się z kodu QR przy drzwiach. Bez check-inu w 15 minut sala wraca na mapę jako wolna.
- **Agent:** Kod QR przy drzwiach i zwolnienie sali po 15 minutach wspierają check-in. Co zobaczy pracownik, gdy sala zostanie zwolniona? Nowy wymóg: zarząd chce co miesiąc raport wykorzystania biur, żeby zmniejszyć powierzchnię. Jest teraz na liście obok tablicy. Jak zmienia to Twoje rozwiązanie?
- **Agent:** Jaki ekran pokaże office managerowi miesięczny raport i jaką miarę wykorzystania sal uwzględnisz?
- **Candidate:** Myślę, że skończyłem tę część. Możemy przejść dalej?
- **Agent:** Proponuję przejść do fazy Projekt systemu. Potwierdź przyciskiem na ekranie.
- **Agent:** Teraz zaprojektujmy komponenty i przepływ danych, także dla miesięcznego raportu wykorzystania biur. Jakie główne komponenty systemu zaproponujesz?
- **Agent:** Możesz zacząć od przepływu rezerwacji: który komponent zapisze rezerwację, a który zaktualizuje dostępność sali?
- **Candidate:** Dobrze, uwzględnię nowe wymaganie: Zarząd chce co miesiąc raport wykorzystania biur, żeby zmniejszyć powierzchnię.. Zmienię projekt tak, żeby to obsłużyć, i dopiszę to na tablicy.
- **Agent:** Jakie dane i komponenty wykorzystasz, by obliczyć miesięczne wykorzystanie biur, i dlaczego?
- **Candidate:** Mam serwis rezerwacji z PostgreSQL. Rezerwacja ma unikalne ograniczenie na salę i przedział czasu, żeby nie było podwójnych rezerwacji.
- **Agent:** Jak zapewnisz, że baza wykryje nakładające się rezerwacje, a nie tylko identyczne przedziały?
- **Agent:** W PostgreSQL możesz rozważyć ograniczenie działające na zakresach czasu. Jak sprawisz, by baza odrzucała nakładające się rezerwacje tej samej sali?
- **Candidate:** Każda rezerwacja planuje zadanie w kolejce na start plus 15 minut. Jeśli nie ma check-inu, zadanie zwalnia salę.
- **Agent:** Jak obsłużysz opóźnione lub powtórzone zadanie zwalniające, żeby nie zwolnić sali po wykonanym check-inie?
- **Agent:** Powiąż zadanie z konkretną rezerwacją i jej wersją. Jak sprawdzisz, że nadal wolno ją zwolnić?
- **Candidate:** Mapę pięter z zajętością trzymam w cache i odświeżam po każdej zmianie. Czasy zapisuję w UTC ze strefą czasową biura.
- **Agent:** Jak zapewnisz spójność cache’u, jeśli równoczesne rezerwacje zmienią dostępność tej samej sali?

Released requirements: Zarząd chce co miesiąc raport wykorzystania biur, żeby zmniejszyć powierzchnię.

Result: 47/100.
- Zrozumienie użytkownika: 3/5. Kandydat rozróżnił pracowników szukających sali lub biurka od osób zarządzających wykorzystaniem biura, ale nie wskazał, czyje potrzeby mają pierwszeństwo i dlaczego.
- Definicja problemu: 4/5. Kandydat trafnie wskazał, że puste rezerwacje blokują sale widoczne w kalendarzu jako zajęte, i powiązał ten problem z potwierdzeniem obecności oraz zwolnieniem sali po 15 minutach; nie wyjaśnił jednak, jak ten priorytet wpływa na zakres obsługi biurek.
- Metryki sukcesu: 3/5. Odsetek rezerwacji z potwierdzeniem obecności i czas znalezienia wolnej sali to użyteczne miary, ale pierwsza z nich nie pokazuje, przez jaką część dostępnego czasu sale są faktycznie używane.
- Kompletność przepływu: 2/5. Tablica prowadzi od mapy przez szczegóły sali do potwierdzenia obecności, a rozmowa wyjaśnia rolę kodu QR, ale brakuje potwierdzenia rezerwacji, ścieżki na wypadek braku wolnych sal i przepływu rezerwacji biurka.
- Prostota interfejsu: 4/5. Trzy ekrany mają czytelne role: mapa z krótką legendą pokazuje dostępność, szczegóły grupują pojemność, sprzęt i terminy, a ekran potwierdzenia obecności ma jeden przycisk; rezerwowanie najbliższego terminu zamiast wybranego przez pracownika może jednak prowadzić do pomyłek.
- Komponenty i odpowiedzialności: 3/5. Tablica rozdziela aplikację, serwis rezerwacji, PostgreSQL, kolejkę i pamięć podręczną, a rozmowa opisuje zadanie zwalniające salę; kandydat nie doprecyzował jednak, jak baza odrzuci nakładające się przedziały ani jak ponowione zadanie uniknie zwolnienia sali po potwierdzeniu obecności.
- Skalowanie: 2/5. Pamięć podręczna mapy odciąża odczyty, a kolejka pozwala odroczyć zwalnianie sal, ale kandydat nie wyjaśnił, jak utrzyma aktualność map przy równoczesnych zapisach ani jak rozwiązanie obsłuży rosnącą liczbę biur.
- Reakcja na nowe wymagania: 2/5. Kandydat potwierdził, że uwzględni miesięczny raport dla zarządu, ale nie dodał go do tablicy ani nie określił danych, miary wykorzystania czy sposobu przygotowania raportu.
- Strengths: Kandydat odróżnił zajętość w kalendarzu od faktycznego użycia sali i zaproponował zwolnienie jej po 15 minutach bez potwierdzenia obecności.; Mapa z trzema stanami oraz szczegóły z pojemnością, sprzętem i wolnymi godzinami pomagają szybko ocenić, czy sala pasuje do spotkania.; Kandydat wydzielił opóźnione zwalnianie sal do kolejki i uwzględnił strefy czasowe biur w projekcie danych.
- To improve: Domknij ścieżki rezerwacji sali i biurka: pokaż wybór biura i terminu, alternatywy przy braku dostępności oraz potwierdzenie rezerwacji.; Przełóż wymóg zarządu na konkretny raport miesięczny: zdefiniuj wiarygodny pomiar czasu faktycznego użycia względem dostępnych godzin i pokaż, jak porównasz sale oraz biurka między biurami.; Zaprojektuj ochronę przed nakładającymi się rezerwacjami, zwalnianie odporne na ponowienie zadania oraz odświeżanie dostępności odporne na równoczesne zapisy.

## Session 9: PRODUCT_DECOMPOSITION, SENIOR, EN, task "Platforma wolontariatu w mieście"

- **Agent:** Hi, let’s get started: who are the key users of this platform, and which problem should it prioritize for them?
- **Agent:** You can start with the two sides of the platform: what does each need, and where might their needs fail to line up?
- **Candidate:** This is a two-sided marketplace: NGOs need people, and residents have a few hours a month. Without both sides the platform does not work.
- **Agent:** Which unmet need would you prioritize first, and why: helping NGOs fill opportunities or helping residents find ones they can trust and fit into their schedule?
- **Agent:** What would make a resident trust an opportunity enough to sign up?
- **Candidate:** Residents cannot find short tasks near home. NGOs do not trust new volunteers and suffer from no-shows.
- **Agent:** What would you prioritize to build trust and reduce no-shows for both residents and NGOs?
- **Agent:** Would a map of nearby short tasks help residents decide? What first action would you measure to see if it works?
- **Candidate:** The north star metric is hours of help per month. I also track activation: the share of new volunteers who attend a first task within 30 days.
- **Agent:** Good choice of a north star and an activation measure. Beyond first-task attendance, what retention metric would show volunteers keep helping over time?
- **Agent:** How could a map of nearby opportunities help residents choose a task that fits their schedule?
- **Candidate:** I think I am done with this part. Can we move on?
- **Agent:** I propose moving to the next phase, Interface Design; please confirm using the button on the screen.
- **Agent:** Let’s map the main user flow screen by screen, starting with the first screen: what should residents see to find nearby opportunities?
- **Agent:** To make the first screen concrete, would residents land on a map of nearby tasks or a list?
- **Candidate:** The first screen is a map of tasks near me with a legend for today, this week and online tasks.
- **Agent:** When a resident selects a task on the map, what should the next screen show before they sign up?
- **Agent:** Which two trust signals should appear on a task screen before someone commits?
- **Candidate:** Task details show the NGO, the time, the place and the requirements, with one sign up button.
- **Agent:** After someone taps “Sign up,” what screen confirms their place and explains the next steps?
- **Agent:** If a task is full or signup fails, where should the resident go next?
- **Candidate:** The My hours screen lists past tasks and lets the volunteer download a certificate.
- **Agent:** How does a volunteer get from “Sign up” to “My hours”? New requirement: some tasks require a criminal record certificate. It’s now in the list next to the board. How does this change your flow?
- **Agent:** For a task that requires a criminal record certificate, what should the volunteer see or complete before signing up?
- **Candidate:** I think I am done with this part. Can we move on?
- **Agent:** I propose moving to the next phase, Projekt systemu; please confirm using the button on the screen.
- **Agent:** In this phase, we’ll design the system behind your map and signup flow; what components would handle opportunity discovery, signup, and criminal-record verification?
- **Agent:** As a starting point, where would you persist signups, and how would you prevent overbooking when several volunteers sign up at once?
- **Candidate:** OK, I will handle the new requirement: Niektóre zadania wymagają zaświadczenia o niekaralności.. I will change the design to support it and add it to the board.
- **Agent:** How would you verify this certificate while minimizing sensitive-data exposure and preventing ineligible signups?
- **Candidate:** I use one matching service with PostgreSQL and PostGIS for location queries. Tasks and sign-ups are separate tables.
- **Agent:** How would you prevent overbooking when concurrent signups compete for the final spot?
- **Agent:** As listings grow across the city, how would you keep nearby-task map queries fast without overloading PostgreSQL?
- **Candidate:** Notifications go through a queue to a worker. The map of tasks is cached per area for a few minutes.
- **Agent:** How would you enforce certificate eligibility at signup without storing the sensitive certificate itself?
- **Agent:** If verification is pending or later expires, how should that affect signup and attendance?
- **Candidate:** For a flood with thousands of sign-ups per hour, the sign-up endpoint writes to a queue first and a worker confirms places, so the database is not overloaded.
- **Agent:** With queue-first signup, how would you reserve the last spot atomically and handle worker retries without duplicate bookings?

Released requirements: Niektóre zadania wymagają zaświadczenia o niekaralności.

Result: 38/100.
- Zrozumienie użytkownika: 3/5. The candidate identified both sides and named distinct needs: residents want short, nearby tasks, while NGOs need reliable volunteers and face no-shows; the board captured only residents, and the candidate did not explore what earns trust on either side.
- Definicja problemu: 3/5. The board tied difficulty finding short, trusted tasks to a clear goal of increasing volunteer hours, but time-and-place matching addresses convenience rather than trust, and the candidate did not explain why resident discovery should take priority over NGO staffing reliability.
- Metryki sukcesu: 3/5. Monthly volunteer hours aligned with the product goal, and first-task attendance within 30 days was a meaningful activation metric, but the candidate did not define retention or a marketplace health metric such as fill rate or no-show rate.
- Kompletność przepływu: 2/5. The map and task details support discovery, but the board jumps from Sign up to a past-hours screen without confirming a booking, showing next steps, or handling full tasks, failed signups, or eligibility checks.
- Prostota interfejsu: 3/5. The screens were uncluttered, with a map, brief task details, and one primary signup action, but the legend mixes time windows with an online participation mode and does not show how users narrow results to fit their availability.
- Komponenty i odpowiedzialności: 3/5. The client, matching service, PostGIS database, notification queue and worker, and map cache formed a coherent baseline, with separate task and signup tables, but responsibility for enforcing capacity and confirming bookings remained unspecified.
- Skalowanie: 2/5. Regional caching and queue-first signup can reduce read load and smooth bursts, but the candidate did not show that the expected traffic justified asynchronous signup or explain atomic capacity updates, idempotent retries, or how pending confirmations reach users.
- Reakcja na nowe wymagania: 1/5. The candidate acknowledged the criminal-record certificate requirement and promised a board update, but neither the final boards nor the conversation showed an eligibility step, verification state, or enforcement at signup.
- Strengths: The candidate recognized the marketplace dependency and distinguished residents’ scheduling and location needs from NGOs’ concerns about volunteer reliability.; Measuring first-task attendance within 30 days captured actual participation rather than treating registration as activation.; PostGIS, short-lived area caching, and queued notifications were practical choices for a map-based volunteer platform.
- To improve: Explain which marketplace problem to solve first, test that choice with both sides, and pair volunteer hours with repeat attendance and NGO fill or no-show rates.; Complete the signup flow with confirmation, next steps, and recovery paths, and show how volunteers prove eligibility before booking a restricted task without exposing the underlying certificate unnecessarily.; Define the booking guarantees before introducing asynchronous signup: reserve capacity atomically, make retries idempotent, and justify the queue against a simpler transactional design using expected load.

## Session 10: SYSTEM_DESIGN, MID, PL, task "Rezerwacja wizyt u lekarza"

- **Agent:** Dzień dobry! Jakie główne komponenty zaprojektował(a)by Pan/Pani w systemie rezerwacji wizyt i za co każdy z nich odpowiada?
- **Agent:** Jak system będzie przechowywał dostępność lekarzy i wolne terminy?
- **Candidate:** Najważniejsze są dwa przepływy: pacjent szuka wolnych terminów i rezerwuje jeden z nich. Wyszukiwań jest dużo więcej niż rezerwacji.
- **Agent:** Skoro wyszukiwań jest znacznie więcej, jak zaprojektuje Pan/Pani wyszukiwanie wolnych terminów, żeby obsłużyć duży ruch?
- **Agent:** Jakie dane o wolnych terminach udostępnił(a)by Pan/Pani do szybkiego wyszukiwania?
- **Candidate (voice):** Skoro wyszukiwań jest znacznie więcej, jak zaprojektuje pan/pani wyszukiwanie wolnych terminów, żeby obsłużyć duży ruch?
- **Agent:** Jakie dane o wolnych terminach umieści Pan/Pani w cache’u i jak zadba o ich aktualność po rezerwacji?
- **Agent:** Jak zagwarantuje Pan/Pani, że dwóch pacjentów nie zarezerwuje tego samego terminu?
- **Candidate (voice):** Jakie dane o wolnych terminach udostępnił, aby pan/pani do szybkiego wyszukiwania?
- **Agent:** Proszę konkretnie wskazać, jakie informacje o wolnych terminach powinien zwracać system podczas wyszukiwania.
- **Agent:** Jak reprezentował(a)by Pan/Pani dostępność lekarza: jako grafik, konkretne terminy czy oba modele?
- **Candidate (voice):** Jak system będzie przechowywał dostępność lekarzy i wolne terminy?
- **Agent:** Proszę krótko wyjaśnić, jak modelował(a)by Pan/Pani dostępność lekarza. Nowe wymaganie: „Dwóch pacjentów nie może zarezerwować tego samego terminu.” Jest teraz na liście obok tablicy. Jak uwzględni je Pan/Pani w projekcie?

Released requirements: Dwóch pacjentów nie może zarezerwować tego samego terminu.

Result: 25/100.
- Komponenty i odpowiedzialności: 3/5. Tablica rozdziela role aplikacji, serwisu rezerwacji, PostgreSQL, pamięci podręcznej i kolejki przypomnień, ale nie wyjaśnia modelu dostępności lekarzy ani tego, kto pobiera zadania z kolejki i wysyła przypomnienia.
- Skalowanie: 2/5. Kandydat zauważył, że wyszukiwań jest więcej niż rezerwacji, i dodał pamięć podręczną wolnych terminów, ale nie opisał indeksowania zapytań, zasilania pamięci podręcznej ani jej aktualizacji po rezerwacji.
- Reakcja na nowe wymagania: 1/5. Kandydat nie odpowiedział na wymaganie zakazu podwójnej rezerwacji, a tablica nie pokazuje żadnego mechanizmu rozstrzygającego równoczesne próby rezerwacji tego samego terminu.
- Strengths: Kandydat wyróżnił dwa główne przepływy: wyszukiwanie wolnych terminów i rezerwację wybranego terminu.; Tablica jasno pokazuje, że aplikacja pacjenta komunikuje się z serwisem rezerwacji, który odczytuje i zapisuje dane w PostgreSQL.; Umieszczenie przypomnień w osobnej kolejce pozwala oddzielić ich wysyłkę od obsługi żądania rezerwacji.
- To improve: Wyjaśnij, jak grafik i wyjątki przekładają się na konkretne terminy, oraz wskaż komponent odpowiedzialny za wysyłanie przypomnień.; Opisz filtry i indeksy wyszukiwania oraz sposób zasilania i odświeżania pamięci podręcznej po rezerwacji.; Zaproponuj ograniczenie unikalności aktywnej rezerwacji dla danego terminu w PostgreSQL i wyjaśnij, jaki komunikat otrzyma pacjent, którego równoczesna próba się nie powiedzie.

