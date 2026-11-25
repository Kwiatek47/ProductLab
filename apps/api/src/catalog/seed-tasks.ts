import { Level, PrismaClient } from '../generated/prisma/client';

export interface SeedTask {
  title: string;
  text: string;
  modes: string[];
  level: Level;
  expectedTopics: string[];
  plannedRequirements: string[];
}

/**
 * Tasks that make the app usable right after setup (spec 002/R4).
 * Every mode and level in definitions.ts needs at least 2 of them.
 * The title here is the seed key (`Task.seedKey`). The seed adds each key once, so a task an
 * admin renamed or archived is never added again. Do not change a title here: it would add a new task.
 */
export const SEED_TASKS: readonly SeedTask[] = [
  {
    title: 'Skracacz linków',
    text: 'Zaprojektuj serwis, który zamienia długie adresy URL na krótkie linki i przekierowuje użytkowników pod oryginalny adres.',
    modes: ['SYSTEM_DESIGN'],
    level: 'JUNIOR',
    expectedTopics: ['generating short codes', 'database for the mapping', 'redirect flow', 'read-heavy traffic and cache'],
    plannedRequirements: [
      'Linki mają wygasać po 30 dniach, jeśli nikt ich nie otworzył.',
      'Użytkownik chce widzieć liczbę kliknięć każdego linku.',
      'Firma chce własne, czytelne aliasy, na przykład /promocja.',
    ],
  },
  {
    title: 'Licznik odwiedzin strony',
    text: 'Zaprojektuj system, który liczy odwiedziny stron internetowych klientów i pokazuje im dzienne statystyki.',
    modes: ['SYSTEM_DESIGN'],
    level: 'JUNIOR',
    expectedTopics: ['collecting events', 'counting and aggregation', 'storage of statistics', 'dashboard reads'],
    plannedRequirements: [
      'Klienci chcą widzieć liczbę odwiedzin na żywo, z opóźnieniem do 5 sekund.',
      'Jedna strona klienta trafiła na pierwszą stronę serwisu informacyjnego i ma 100 razy więcej ruchu.',
      'Trzeba odróżniać unikalnych użytkowników od wszystkich odwiedzin.',
    ],
  },
  {
    title: 'Powiadomienia w aplikacji mobilnej',
    text: 'Zaprojektuj system, który wysyła powiadomienia push do użytkowników aplikacji mobilnej sklepu internetowego.',
    modes: ['SYSTEM_DESIGN'],
    level: 'MID',
    expectedTopics: ['queue for notifications', 'push providers', 'user preferences', 'retries and failures'],
    plannedRequirements: [
      'Marketing chce wysłać jedną kampanię do 5 milionów użytkowników w 10 minut.',
      'Użytkownik nie może dostać tego samego powiadomienia dwa razy.',
      'Powiadomienia nie mogą przychodzić w nocy w strefie czasowej użytkownika.',
      'Trzeba mierzyć, ile powiadomień zostało otwartych.',
    ],
  },
  {
    title: 'Rezerwacja wizyt u lekarza',
    text: 'Zaprojektuj system rezerwacji wizyt, w którym pacjenci widzą wolne terminy lekarzy i rezerwują wizytę.',
    modes: ['SYSTEM_DESIGN'],
    level: 'MID',
    expectedTopics: ['availability model', 'double booking and consistency', 'search of free slots', 'reminders'],
    plannedRequirements: [
      'Dwóch pacjentów nie może zarezerwować tego samego terminu.',
      'Pacjent dostaje przypomnienie SMS 24 godziny przed wizytą.',
      'Przychodnie z innego systemu przysyłają swoje terminy co 5 minut.',
    ],
  },
  {
    title: 'Czat dla zespołów',
    text: 'Zaprojektuj aplikację czatu dla firm, z kanałami zespołów i wiadomościami bezpośrednimi.',
    modes: ['SYSTEM_DESIGN'],
    level: 'SENIOR',
    expectedTopics: ['real-time delivery', 'message storage and history', 'presence', 'fan-out to channel members', 'scaling connections'],
    plannedRequirements: [
      'Największy klient ma kanał z 50 tysiącami członków.',
      'Wiadomości muszą być dostarczone w tej samej kolejności wszystkim członkom kanału.',
      'Użytkownik chce przeszukiwać całą historię wiadomości.',
      'Klient z Unii Europejskiej wymaga, aby dane były przechowywane tylko w UE.',
    ],
  },
  {
    title: 'Przejazdy na żądanie',
    text: 'Zaprojektuj backend aplikacji, w której pasażer zamawia przejazd, a system dobiera najbliższego wolnego kierowcę.',
    modes: ['SYSTEM_DESIGN'],
    level: 'SENIOR',
    expectedTopics: ['location updates', 'geospatial index', 'matching drivers', 'trip state machine', 'peak traffic'],
    plannedRequirements: [
      'W godzinach szczytu ceny rosną zależnie od popytu w danej dzielnicy.',
      'Kierowcy wysyłają położenie co 2 sekundy, jest ich 200 tysięcy jednocześnie.',
      'Pasażer chce widzieć kierowcę na mapie w czasie rzeczywistym.',
    ],
  },
  // Product Sense and Product Decomposition (T14). The topics cover the product sense,
  // UI and system design phases, so one task serves both modes.
  {
    title: 'Aplikacja do dzielenia rachunków',
    text: 'Zaprojektuj aplikację, w której znajomi zapisują wspólne wydatki, na przykład na wyjeździe, i sprawdzają, kto komu ile oddaje.',
    modes: ['PRODUCT_SENSE', 'PRODUCT_DECOMPOSITION'],
    level: 'JUNIOR',
    expectedTopics: ['target users', 'main problem of settling debts', 'adding an expense', 'balance view', 'success metric'],
    plannedRequirements: [
      'Część znajomych płaci w euro, a część w złotówkach.',
      'Użytkownicy chcą dodać wydatek bez internetu, na przykład w górach.',
      'Firma chce zarabiać na aplikacji, ale bez reklam.',
    ],
  },
  {
    title: 'Lista zakupów dla domowników',
    text: 'Zaprojektuj wspólną listę zakupów dla osób, które mieszkają razem, tak aby nikt nie kupował tego samego dwa razy.',
    modes: ['PRODUCT_SENSE', 'PRODUCT_DECOMPOSITION'],
    level: 'JUNIOR',
    expectedTopics: ['household members as users', 'duplicate purchases', 'shared list updates', 'marking items as bought', 'success metric'],
    plannedRequirements: [
      'Domownicy chcą wiedzieć, kto jest teraz w sklepie.',
      'Lista ma podpowiadać produkty, które rodzina kupuje co tydzień.',
      'Jeden z domowników nie ma smartfona, tylko zwykły telefon.',
    ],
  },
  {
    title: 'Rezerwacja sal w biurze',
    text: 'Zaprojektuj produkt, w którym pracownicy firmy z kilkoma biurami rezerwują sale konferencyjne i biurka.',
    modes: ['PRODUCT_SENSE', 'PRODUCT_DECOMPOSITION'],
    level: 'MID',
    expectedTopics: ['employees and office managers', 'empty booked rooms', 'finding a free room', 'check-in flow', 'room usage metric'],
    plannedRequirements: [
      'Sala zarezerwowana, ale niezajęta przez 15 minut, ma się sama zwolnić.',
      'Firma otwiera biuro w innej strefie czasowej.',
      'Zarząd chce co miesiąc raport wykorzystania biur, żeby zmniejszyć powierzchnię.',
    ],
  },
  {
    title: 'Aplikacja dla biegaczy amatorów',
    text: 'Zaprojektuj aplikację, która pomaga początkującym biegaczom regularnie trenować i nie rezygnować po kilku tygodniach.',
    modes: ['PRODUCT_SENSE', 'PRODUCT_DECOMPOSITION'],
    level: 'MID',
    expectedTopics: ['beginner runners', 'motivation and dropping out', 'training plan', 'progress screen', 'retention metric'],
    plannedRequirements: [
      'Użytkownicy chcą biegać razem ze znajomymi, choć mieszkają w różnych miastach.',
      'Aplikacja ma działać z zegarkami sportowymi trzech różnych firm.',
      'Lekarz radzi, aby po kontuzji plan treningowy sam się zmieniał.',
      'Partner biznesowy chce nagradzać biegaczy zniżkami na buty.',
    ],
  },
  {
    title: 'Platforma wolontariatu w mieście',
    text: 'Zaprojektuj platformę, która łączy organizacje pozarządowe w dużym mieście z mieszkańcami, którzy chcą pomagać kilka godzin w miesiącu.',
    modes: ['PRODUCT_SENSE', 'PRODUCT_DECOMPOSITION'],
    level: 'SENIOR',
    expectedTopics: ['two-sided marketplace', 'trust between volunteers and organisations', 'matching by time and place', 'map of opportunities', 'activation and retention metrics'],
    plannedRequirements: [
      'Urząd miasta chce co kwartał widzieć, ile godzin pomocy przepracowano w każdej dzielnicy.',
      'Niektóre zadania wymagają zaświadczenia o niekaralności.',
      'W czasie powodzi tysiące osób zgłaszają się w ciągu jednej godziny.',
      'Organizacje chcą wysyłać wolontariuszom podziękowania i zaświadczenia.',
    ],
  },
  {
    title: 'Planowanie posiłków dla rodzin',
    text: 'Zaprojektuj produkt, który pomaga zapracowanym rodzicom planować posiłki na cały tydzień i robić jedne zakupy.',
    modes: ['PRODUCT_SENSE', 'PRODUCT_DECOMPOSITION'],
    level: 'SENIOR',
    expectedTopics: ['busy parents', 'decision fatigue and food waste', 'weekly plan', 'shopping list from the plan', 'business model', 'success metric'],
    plannedRequirements: [
      'Jedno dziecko w rodzinie ma alergię na orzechy.',
      'Sieć sklepów chce, aby lista zakupów trafiała prosto do jej koszyka online.',
      'Użytkownicy chcą wiedzieć, ile kosztuje plan na cały tydzień.',
    ],
  },
];

/** Any fixed number. It names the PostgreSQL advisory lock of the seed. */
const seedLockId = 2002;

/**
 * Adds the seed tasks that are missing. Running it again adds nothing.
 * Returns the number of tasks added.
 */
export async function seedTasks(prisma: PrismaClient): Promise<number> {
  return prisma.$transaction(async (tx) => {
    // Two seeds at the same time (for example parallel test suites) must not both add a task.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${seedLockId})`;
    let added = 0;
    for (const task of SEED_TASKS) {
      const seedKey = task.title;
      if (await tx.task.findUnique({ where: { seedKey }, select: { id: true } })) continue;
      // A task from a seed run before seed keys existed: mark it, do not add it again.
      const unmarked = await tx.task.findFirst({ where: { title: task.title, seedKey: null }, select: { id: true } });
      if (unmarked) {
        await tx.task.update({ where: { id: unmarked.id }, data: { seedKey } });
        continue;
      }
      await tx.task.create({ data: { ...task, seedKey } });
      added += 1;
    }
    return added;
  });
}
