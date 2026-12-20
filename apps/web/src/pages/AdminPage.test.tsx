import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, vi } from 'vitest';
import type { AdminTask, AdminUser } from '../api';
import { jsonResponse, testModes, testUser } from '../test-helpers';
import { AdminPage } from './AdminPage';

const admin = { ...testUser, role: 'ADMIN' as const };

function task(change: Partial<AdminTask>): AdminTask {
  return {
    id: 'task-1',
    number: 1,
    title: 'Skracacz linków',
    text: 'Zaprojektuj serwis skracający linki.',
    modes: ['SYSTEM_DESIGN'],
    level: 'JUNIOR',
    expectedTopics: ['cache'],
    plannedRequirements: ['Linki wygasają po 30 dniach.', 'Użytkownik widzi kliknięcia.', 'Firma chce aliasy linków.'],
    archived: false,
    createdAt: '2026-11-24T10:00:00.000Z',
    updatedAt: '2026-11-24T10:00:00.000Z',
    sessionCount: 0,
    averageScore: null,
    ...change,
  };
}

function adminUser(change: Partial<AdminUser>): AdminUser {
  return {
    id: 'user-2',
    email: 'jan@example.com',
    displayName: 'Jan Kowalski',
    role: 'USER',
    createdAt: '2026-11-24T10:00:00.000Z',
    sessionCount: 0,
    ...change,
  };
}

/** The logged-in admin as the users section lists them. */
const meListed = adminUser({ id: admin.id, email: admin.email, displayName: admin.displayName, role: 'ADMIN', sessionCount: 2 });
const jan = adminUser({ id: 'user-2', displayName: 'Jan Kowalski', email: 'jan@example.com', sessionCount: 5 });

interface SentRequest {
  method: string;
  url: string;
  body: unknown;
}

/**
 * An in-memory api for the admin page: GET /api/modes and the admin task
 * endpoints with the filters of docs/api.md. `sent` records every request.
 */
interface FakeApiOptions {
  createAnswer?: () => Response | Promise<Response>;
  modesAnswer?: () => Response;
  /** Default: the logged-in admin only. */
  users?: AdminUser[];
  usersAnswer?: () => Response;
  roleAnswer?: () => Response | Promise<Response>;
}

function fakeApi(initial: AdminTask[], options: FakeApiOptions = {}) {
  let tasks = [...initial];
  let users = [...(options.users ?? [meListed])];
  const sent: SentRequest[] = [];
  const fetch = vi.fn((url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    const body: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
    sent.push({ method, url, body });
    const { pathname, searchParams } = new URL(url, 'http://localhost');
    const id = decodeURIComponent(pathname.split('/')[3] ?? '');
    if (method === 'GET' && pathname === '/api/modes') {
      return Promise.resolve(options.modesAnswer ? options.modesAnswer() : jsonResponse(200, testModes));
    }
    if (method === 'GET' && pathname === '/api/tasks') {
      const search = searchParams.get('search')?.toLowerCase() ?? '';
      const archived = searchParams.get('archived');
      const mode = searchParams.get('mode');
      const limit = Number(searchParams.get('limit') ?? 20);
      const page = Number(searchParams.get('page') ?? 1);
      const matching = tasks.filter(
        (item) =>
          item.title.toLowerCase().includes(search) &&
          (archived === null || String(item.archived) === archived) &&
          (mode === null || item.modes.includes(mode)),
      );
      const items = matching.slice((page - 1) * limit, page * limit);
      return Promise.resolve(jsonResponse(200, { items, total: matching.length, page, limit }));
    }
    if (method === 'GET' && pathname === '/api/users') {
      if (options.usersAnswer) return Promise.resolve(options.usersAnswer());
      const limit = Number(searchParams.get('limit') ?? 20);
      const page = Number(searchParams.get('page') ?? 1);
      const items = users.slice((page - 1) * limit, page * limit);
      return Promise.resolve(jsonResponse(200, { items, total: users.length, page, limit }));
    }
    if (method === 'PUT' && pathname.startsWith('/api/users/')) {
      if (options.roleAnswer) return Promise.resolve(options.roleAnswer());
      users = users.map((item) => (item.id === id ? { ...item, ...(body as Partial<AdminUser>) } : item));
      return Promise.resolve(jsonResponse(200, users.find((item) => item.id === id)));
    }
    if (method === 'POST' && pathname === '/api/tasks') {
      if (options.createAnswer) return Promise.resolve(options.createAnswer());
      const created = task({ ...(body as Partial<AdminTask>), id: `task-${tasks.length + 1}`, number: tasks.length + 1 });
      tasks = [...tasks, created];
      return Promise.resolve(jsonResponse(201, created));
    }
    if (method === 'PUT') {
      tasks = tasks.map((item) => (item.id === id ? { ...item, ...(body as Partial<AdminTask>) } : item));
      return Promise.resolve(jsonResponse(200, tasks.find((item) => item.id === id)));
    }
    if (method === 'DELETE') {
      tasks = tasks.map((item) => (item.id === id ? { ...item, archived: true } : item));
      return Promise.resolve(new Response(null, { status: 204 }));
    }
    throw new Error(`Unexpected request: ${method} ${url}`);
  });
  vi.stubGlobal('fetch', fetch);
  return { sent };
}

function renderAdmin() {
  render(
    <MemoryRouter>
      <AdminPage user={admin} />
    </MemoryRouter>,
  );
}

/** The role switch of one user in the users section. */
async function roleSwitch(displayName: string): Promise<HTMLElement> {
  return screen.findByRole('group', { name: `Rola: ${displayName}` });
}

async function catalogRows(): Promise<HTMLElement[]> {
  const table = await screen.findByRole('table');
  return within(table).getAllByRole('row').slice(1);
}

const shortener = task({ id: 'task-1', number: 1, title: 'Skracacz linków', sessionCount: 4, averageScore: 66 });
const chat = task({
  id: 'task-2',
  number: 2,
  title: 'Czat dla zespołów',
  level: 'SENIOR',
  plannedRequirements: ['Kanał ma 50 tysięcy osób.', 'Kolejność wiadomości jest stała.', 'Wyszukiwanie w historii.', 'Dane tylko w UE.'],
});
const archivedTask = task({ id: 'task-3', number: 3, title: 'Stary licznik', archived: true });

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('AdminPage catalog', () => {
  it('shows the active task count and the active tasks with level, requirements, sessions and average score', async () => {
    fakeApi([shortener, chat, archivedTask]);

    renderAdmin();

    expect(await screen.findByText('Aktywne zadania: 2')).toBeInTheDocument();
    const rows = await catalogRows();
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringContaining('1. Skracacz linków'),
      expect.stringContaining('2. Czat dla zespołów'),
    ]);
    const [first, second] = rows as [HTMLElement, HTMLElement];
    expect(within(first).getAllByRole('cell').map((cell) => cell.textContent)).toEqual([
      '1. Skracacz linków',
      'Junior',
      '3',
      '4',
      '66',
      'EdytujArchiwizuj',
    ]);
    expect(within(second).getAllByRole('cell')[4]).toHaveTextContent('–');
  });

  it('sends the search and the mode filter, and shows archived tasks with "Przywróć" after "Pokaż archiwalne"', async () => {
    const { sent } = fakeApi([shortener, chat, archivedTask]);
    renderAdmin();
    await catalogRows();

    fireEvent.change(screen.getByRole('searchbox', { name: 'Szukaj' }), { target: { value: 'czat' } });
    expect(await screen.findByText('2. Czat dla zespołów')).toBeInTheDocument();
    expect(screen.queryByText('1. Skracacz linków')).not.toBeInTheDocument();

    fireEvent.change(screen.getByRole('combobox', { name: 'Tryb' }), { target: { value: 'SYSTEM_DESIGN' } });
    fireEvent.change(screen.getByRole('searchbox', { name: 'Szukaj' }), { target: { value: '' } });
    fireEvent.click(screen.getByRole('checkbox', { name: 'Pokaż archiwalne' }));

    const archivedRow = (await screen.findByText(/Stary licznik/)).closest('tr') as HTMLElement;
    expect(within(archivedRow).getByText('Archiwalne')).toBeInTheDocument();
    expect(within(archivedRow).getByRole('button', { name: 'Przywróć' })).toBeInTheDocument();
    expect(sent.map((request) => request.url)).toContain('/api/tasks?search=czat&archived=false&page=1&limit=20');
    expect(sent.at(-1)?.url).toBe('/api/tasks?mode=SYSTEM_DESIGN&page=1&limit=20');
  });

  it('shows a message when no task matches the filters', async () => {
    fakeApi([shortener]);
    renderAdmin();
    await catalogRows();

    fireEvent.change(screen.getByRole('searchbox', { name: 'Szukaj' }), { target: { value: 'nic takiego' } });

    expect(await screen.findByText('Brak zadań dla tych filtrów.')).toBeInTheDocument();
  });

  it('archives a task, shows a toast, and "Cofnij" restores it', async () => {
    const { sent } = fakeApi([shortener, chat]);
    renderAdmin();
    const [first] = (await catalogRows()) as [HTMLElement];

    fireEvent.click(within(first).getByRole('button', { name: 'Archiwizuj' }));

    const toast = await screen.findByRole('status');
    expect(toast).toHaveTextContent('Zarchiwizowano zadanie „Skracacz linków”.');
    expect(await screen.findByText('Aktywne zadania: 1')).toBeInTheDocument();
    expect(screen.queryByText('1. Skracacz linków')).not.toBeInTheDocument();
    expect(sent).toContainEqual({ method: 'DELETE', url: '/api/tasks/task-1', body: undefined });

    fireEvent.click(within(toast).getByRole('button', { name: 'Cofnij' }));

    expect(await screen.findByText('1. Skracacz linków')).toBeInTheDocument();
    expect(await screen.findByText('Aktywne zadania: 2')).toBeInTheDocument();
    expect(sent).toContainEqual({ method: 'PUT', url: '/api/tasks/task-1', body: { archived: false } });
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('restores an archived task with "Przywróć"', async () => {
    const { sent } = fakeApi([shortener, archivedTask]);
    renderAdmin();
    await catalogRows();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Pokaż archiwalne' }));

    fireEvent.click(await screen.findByRole('button', { name: 'Przywróć' }));

    expect(await screen.findByText('Aktywne zadania: 2')).toBeInTheDocument();
    expect(sent).toContainEqual({ method: 'PUT', url: '/api/tasks/task-3', body: { archived: false } });
  });

  it('pages through more than 20 tasks', async () => {
    const many = Array.from({ length: 21 }, (_, index) =>
      task({ id: `task-${index + 1}`, number: index + 1, title: `Zadanie ${index + 1}` }),
    );
    fakeApi(many);
    renderAdmin();
    expect(await catalogRows()).toHaveLength(20);

    fireEvent.click(screen.getByRole('button', { name: 'Następna' }));

    expect(await screen.findByText('21. Zadanie 21')).toBeInTheDocument();
    expect(screen.getByText('Strona 2 z 2')).toBeInTheDocument();
  });

  it('goes back to the last page when archiving empties the current page', async () => {
    const many = Array.from({ length: 21 }, (_, index) =>
      task({ id: `task-${index + 1}`, number: index + 1, title: `Zadanie ${index + 1}` }),
    );
    fakeApi(many);
    renderAdmin();
    await catalogRows();
    fireEvent.click(screen.getByRole('button', { name: 'Następna' }));
    const row = (await screen.findByText('21. Zadanie 21')).closest('tr') as HTMLElement;

    fireEvent.click(within(row).getByRole('button', { name: 'Archiwizuj' }));

    expect(await screen.findByText('20. Zadanie 20')).toBeInTheDocument();
    expect(screen.queryByText('Brak zadań dla tych filtrów.')).not.toBeInTheDocument();
  });

  it('says so when the modes cannot be loaded', async () => {
    fakeApi([shortener], { modesAnswer: () => jsonResponse(503, { statusCode: 503 }) });

    renderAdmin();

    expect(await screen.findByRole('alert')).toHaveTextContent('Nie udało się wczytać trybów. Odśwież stronę.');
  });
});

describe('AdminPage task form', () => {
  function field(name: string): HTMLElement {
    return screen.getByRole('textbox', { name });
  }

  it('shows the errors next to the fields and sends nothing when the form is invalid', async () => {
    const { sent } = fakeApi([shortener]);
    renderAdmin();
    await catalogRows();

    fireEvent.click(screen.getByRole('button', { name: 'Nowe zadanie' }));
    const form = await screen.findByRole('dialog', { name: 'Nowe zadanie' });
    fireEvent.change(field('Tytuł'), { target: { value: 'ab' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Zapisz' }));

    expect(field('Tytuł')).toHaveAccessibleDescription('Tytuł musi mieć od 3 do 120 znaków.');
    expect(field('Treść')).toHaveAccessibleDescription('Treść musi mieć od 10 do 2000 znaków.');
    expect(within(form).getByRole('group', { name: 'Tryby' })).toHaveAccessibleDescription('Wybierz co najmniej jeden tryb.');
    expect(within(form).getByRole('group', { name: 'Poziom' })).toHaveAccessibleDescription('Wybierz poziom.');
    expect(within(form).getByRole('group', { name: 'Oczekiwane tematy' })).toHaveAccessibleDescription(
      'Podaj od 1 do 10 tematów, każdy do 100 znaków.',
    );
    expect(within(form).getByRole('group', { name: 'Planowane wymagania' })).toHaveAccessibleDescription(
      'Podaj 3 lub 4 wymagania, każde od 10 do 300 znaków.',
    );
    expect(sent.filter((request) => request.method === 'POST')).toEqual([]);
  });

  it('creates a task, closes the form and shows it in the catalog', async () => {
    const { sent } = fakeApi([shortener]);
    renderAdmin();
    await catalogRows();

    fireEvent.click(screen.getByRole('button', { name: 'Nowe zadanie' }));
    const form = await screen.findByRole('dialog', { name: 'Nowe zadanie' });
    fireEvent.change(field('Tytuł'), { target: { value: ' Czat dla zespołów ' } });
    fireEvent.change(field('Treść'), { target: { value: 'Zaprojektuj czat dla firm.' } });
    fireEvent.click(within(form).getByRole('checkbox', { name: 'System Design' }));
    fireEvent.click(within(form).getByRole('radio', { name: 'Senior' }));
    fireEvent.change(field('Temat 1'), { target: { value: 'fan-out' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Dodaj temat' }));
    fireEvent.change(field('Temat 2'), { target: { value: 'presence' } });
    fireEvent.change(field('Wymaganie 1'), { target: { value: 'Kanał ma 50 tysięcy osób.' } });
    fireEvent.change(field('Wymaganie 2'), { target: { value: 'Kolejność wiadomości jest stała.' } });
    fireEvent.change(field('Wymaganie 3'), { target: { value: 'Wyszukiwanie w całej historii.' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Dodaj wymaganie' }));
    expect(within(form).getByRole('button', { name: 'Dodaj wymaganie' })).toBeDisabled();
    fireEvent.click(within(form).getByRole('button', { name: 'Usuń wymaganie 4' }));
    fireEvent.click(within(form).getByRole('button', { name: 'Zapisz' }));

    expect(await screen.findByText('2. Czat dla zespołów')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Zapisano zadanie.');
    expect(await screen.findByText('Aktywne zadania: 2')).toBeInTheDocument();
    expect(sent.find((request) => request.method === 'POST')?.body).toEqual({
      title: 'Czat dla zespołów',
      text: 'Zaprojektuj czat dla firm.',
      modes: ['SYSTEM_DESIGN'],
      level: 'SENIOR',
      expectedTopics: ['fan-out', 'presence'],
      plannedRequirements: ['Kanał ma 50 tysięcy osób.', 'Kolejność wiadomości jest stała.', 'Wyszukiwanie w całej historii.'],
    });
  });

  it('opens a task with "Edytuj", filled in, and saves the change with PUT', async () => {
    const { sent } = fakeApi([shortener]);
    renderAdmin();
    const [first] = (await catalogRows()) as [HTMLElement];

    fireEvent.click(within(first).getByRole('button', { name: 'Edytuj' }));
    const form = await screen.findByRole('dialog', { name: 'Edytuj zadanie' });
    expect(field('Tytuł')).toHaveValue('Skracacz linków');
    expect(field('Wymaganie 3')).toHaveValue('Firma chce aliasy linków.');
    expect(within(form).getByRole('radio', { name: 'Junior' })).toBeChecked();
    fireEvent.change(field('Tytuł'), { target: { value: 'Skracacz linków 2.0' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Zapisz' }));

    expect(await screen.findByText('1. Skracacz linków 2.0')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Zapisano zadanie.');
    expect(sent.find((request) => request.method === 'PUT')).toEqual({
      method: 'PUT',
      url: '/api/tasks/task-1',
      body: {
        title: 'Skracacz linków 2.0',
        text: shortener.text,
        modes: shortener.modes,
        level: shortener.level,
        expectedTopics: shortener.expectedTopics,
        plannedRequirements: shortener.plannedRequirements,
      },
    });
  });

  it('disables "Anuluj" and "Zapisz" while the task is sent', async () => {
    let answer: (response: Response) => void = () => undefined;
    fakeApi([shortener], { createAnswer: () => new Promise<Response>((resolve) => (answer = resolve)) });
    renderAdmin();
    await catalogRows();
    fireEvent.click(screen.getByRole('button', { name: 'Nowe zadanie' }));
    const form = await screen.findByRole('dialog', { name: 'Nowe zadanie' });
    fireEvent.change(field('Tytuł'), { target: { value: 'Czat dla zespołów' } });
    fireEvent.change(field('Treść'), { target: { value: 'Zaprojektuj czat dla firm.' } });
    fireEvent.click(within(form).getByRole('checkbox', { name: 'System Design' }));
    fireEvent.click(within(form).getByRole('radio', { name: 'Mid' }));
    fireEvent.change(field('Temat 1'), { target: { value: 'fan-out' } });
    fireEvent.change(field('Wymaganie 1'), { target: { value: 'Kanał ma 50 tysięcy osób.' } });
    fireEvent.change(field('Wymaganie 2'), { target: { value: 'Kolejność wiadomości jest stała.' } });
    fireEvent.change(field('Wymaganie 3'), { target: { value: 'Wyszukiwanie w całej historii.' } });

    fireEvent.click(within(form).getByRole('button', { name: 'Zapisz' }));

    expect(within(form).getByRole('button', { name: 'Anuluj' })).toBeDisabled();
    expect(within(form).getByRole('button', { name: 'Zapisz' })).toBeDisabled();
    answer(jsonResponse(400, { statusCode: 400, error: 'Bad Request', message: 'Validation failed' }));
    expect(await within(form).findByRole('alert')).toHaveTextContent('Nie udało się zapisać zadania. Spróbuj ponownie.');
    expect(within(form).getByRole('button', { name: 'Anuluj' })).toBeEnabled();
  });

  it('shows a 400 from the api next to the field', async () => {
    fakeApi([shortener], {
      createAnswer: () =>
        jsonResponse(400, {
          statusCode: 400,
          error: 'Bad Request',
          message: 'Validation failed',
          details: [{ field: 'modes', message: 'must hold only SYSTEM_DESIGN' }],
        }),
    });
    renderAdmin();
    await catalogRows();
    fireEvent.click(screen.getByRole('button', { name: 'Edytuj' }));
    const form = await screen.findByRole('dialog', { name: 'Edytuj zadanie' });
    fireEvent.click(within(form).getByRole('button', { name: 'Anuluj' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Nowe zadanie' }));
    const newForm = await screen.findByRole('dialog', { name: 'Nowe zadanie' });
    fireEvent.change(field('Tytuł'), { target: { value: 'Czat dla zespołów' } });
    fireEvent.change(field('Treść'), { target: { value: 'Zaprojektuj czat dla firm.' } });
    fireEvent.click(within(newForm).getByRole('checkbox', { name: 'System Design' }));
    fireEvent.click(within(newForm).getByRole('radio', { name: 'Mid' }));
    fireEvent.change(field('Temat 1'), { target: { value: 'fan-out' } });
    fireEvent.change(field('Wymaganie 1'), { target: { value: 'Kanał ma 50 tysięcy osób.' } });
    fireEvent.change(field('Wymaganie 2'), { target: { value: 'Kolejność wiadomości jest stała.' } });
    fireEvent.change(field('Wymaganie 3'), { target: { value: 'Wyszukiwanie w całej historii.' } });
    fireEvent.click(within(newForm).getByRole('button', { name: 'Zapisz' }));

    expect(await within(newForm).findByText('Wybierz co najmniej jeden tryb.')).toBeInTheDocument();
    expect(within(newForm).getByRole('group', { name: 'Tryby' })).toHaveAccessibleDescription('Wybierz co najmniej jeden tryb.');
  });
});

describe('AdminPage users', () => {
  it('shows the user count and each user with initials, name, email, session count and role', async () => {
    fakeApi([shortener], { users: [meListed, jan] });

    renderAdmin();

    expect(await screen.findByText('Użytkownicy: 2')).toBeInTheDocument();
    const list = await screen.findByRole('list', { name: 'Użytkownicy' });
    const items = within(list).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    const janItem = items[1] as HTMLElement;
    expect(janItem).toHaveTextContent('JK');
    expect(janItem).toHaveTextContent('Jan Kowalski');
    expect(janItem).toHaveTextContent('jan@example.com');
    expect(janItem).toHaveTextContent('Sesje: 5');
    const janSwitch = await roleSwitch('Jan Kowalski');
    expect(within(janSwitch).getByRole('button', { name: 'USER' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(janSwitch).getByRole('button', { name: 'ADMIN' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('disables the own role switch', async () => {
    fakeApi([shortener], { users: [meListed, jan] });

    renderAdmin();

    const own = await roleSwitch(admin.displayName);
    expect(within(own).getByRole('button', { name: 'ADMIN' })).toBeDisabled();
    expect(within(own).getByRole('button', { name: 'USER' })).toBeDisabled();
    expect(within(own).getByRole('button', { name: 'ADMIN' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('Nie możesz zmienić własnej roli.')).toBeInTheDocument();
    expect(within(await roleSwitch('Jan Kowalski')).getByRole('button', { name: 'ADMIN' })).toBeEnabled();
  });

  it('changes the role of another user with the switch', async () => {
    const { sent } = fakeApi([shortener], { users: [meListed, jan] });
    renderAdmin();

    fireEvent.click(within(await roleSwitch('Jan Kowalski')).getByRole('button', { name: 'ADMIN' }));

    await vi.waitFor(() =>
      expect(within(screen.getByRole('group', { name: 'Rola: Jan Kowalski' })).getByRole('button', { name: 'ADMIN' })).toHaveAttribute(
        'aria-pressed',
        'true',
      ),
    );
    expect(sent).toContainEqual({ method: 'PUT', url: '/api/users/user-2/role', body: { role: 'ADMIN' } });
    expect(within(await roleSwitch('Jan Kowalski')).getByRole('button', { name: 'USER' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('status')).toHaveTextContent('Zmieniono rolę użytkownika Jan Kowalski na ADMIN.');
  });

  it('shows one toast at a time: a role change replaces the archive toast', async () => {
    fakeApi([shortener, chat], { users: [meListed, jan] });
    renderAdmin();
    const [first] = (await catalogRows()) as [HTMLElement];
    fireEvent.click(within(first).getByRole('button', { name: 'Archiwizuj' }));
    expect(await screen.findByText('Zarchiwizowano zadanie „Skracacz linków”.')).toBeInTheDocument();

    fireEvent.click(within(await roleSwitch('Jan Kowalski')).getByRole('button', { name: 'ADMIN' }));

    expect(await screen.findByText('Zmieniono rolę użytkownika Jan Kowalski na ADMIN.')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Zmieniono rolę użytkownika Jan Kowalski na ADMIN.');
    expect(screen.queryByText('Zarchiwizowano zadanie „Skracacz linków”.')).not.toBeInTheDocument();
  });

  it('disables every role switch while a change is sent', async () => {
    const ewa = adminUser({ id: 'user-3', displayName: 'Ewa Lis', email: 'ewa@example.com' });
    let answer: (response: Response) => void = () => undefined;
    fakeApi([shortener], {
      users: [meListed, jan, ewa],
      roleAnswer: () => new Promise<Response>((resolve) => (answer = resolve)),
    });
    renderAdmin();

    fireEvent.click(within(await roleSwitch('Jan Kowalski')).getByRole('button', { name: 'ADMIN' }));

    expect(within(await roleSwitch('Ewa Lis')).getByRole('button', { name: 'ADMIN' })).toBeDisabled();
    answer(jsonResponse(200, { ...jan, role: 'ADMIN' }));
    await vi.waitFor(() =>
      expect(within(screen.getByRole('group', { name: 'Rola: Ewa Lis' })).getByRole('button', { name: 'ADMIN' })).toBeEnabled(),
    );
  });

  it('does not send a request when the pressed role is clicked again', async () => {
    const { sent } = fakeApi([shortener], { users: [meListed, jan] });
    renderAdmin();

    fireEvent.click(within(await roleSwitch('Jan Kowalski')).getByRole('button', { name: 'USER' }));

    expect(sent.filter((request) => request.method === 'PUT')).toEqual([]);
  });

  it('shows an error and keeps the old role when the change fails', async () => {
    fakeApi([shortener], {
      users: [meListed, jan],
      roleAnswer: () => jsonResponse(403, { statusCode: 403, error: 'Forbidden', message: 'Role ADMIN required' }),
    });
    renderAdmin();

    fireEvent.click(within(await roleSwitch('Jan Kowalski')).getByRole('button', { name: 'ADMIN' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Nie udało się zmienić roli. Odśwież stronę i spróbuj ponownie.');
    expect(within(await roleSwitch('Jan Kowalski')).getByRole('button', { name: 'USER' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('shows the users in pages of 20', async () => {
    const many = Array.from({ length: 21 }, (_, index) =>
      adminUser({ id: `user-${index + 10}`, displayName: `Osoba ${index + 1}`, email: `osoba${index + 1}@example.com` }),
    );
    const { sent } = fakeApi([shortener], { users: [meListed, ...many] });
    renderAdmin();
    expect(await screen.findByText('Użytkownicy: 22')).toBeInTheDocument();
    const section = (await screen.findByRole('list', { name: 'Użytkownicy' })).closest('section') as HTMLElement;
    expect(within(section).getByText('Strona 1 z 2')).toBeInTheDocument();

    fireEvent.click(within(section).getByRole('button', { name: 'Następna' }));

    expect(await within(section).findByText('Osoba 21')).toBeInTheDocument();
    expect(within(section).getByText('Strona 2 z 2')).toBeInTheDocument();
    expect(sent.map((request) => request.url)).toContain('/api/users?page=2&limit=20');
  });

  it('shows a message when the users cannot be loaded', async () => {
    fakeApi([shortener], { usersAnswer: () => jsonResponse(500, { statusCode: 500 }) });

    renderAdmin();

    expect(await screen.findByRole('alert')).toHaveTextContent('Nie udało się wczytać użytkowników. Odśwież stronę.');
    expect(screen.getByText('Użytkownicy: …')).toBeInTheDocument();
  });
});
