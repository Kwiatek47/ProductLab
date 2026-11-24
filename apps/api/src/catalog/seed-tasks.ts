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
