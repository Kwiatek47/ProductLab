import { fireEvent, screen, within } from '@testing-library/react';
import { afterEach, vi } from 'vitest';
import { jsonResponse } from '../test-helpers';
import { renderHome, stubHome, testTasks } from './home-test-helpers';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function rows(): HTMLElement[] {
  return within(screen.getByRole('table')).getAllByRole('row').slice(1);
}

describe('Home page, tab "Zadania" (spec 002/R5, UI)', () => {
  it('opens on the "Zadania" tab and lists each task with status, number and title, modes, level and best score', async () => {
    stubHome();
    renderHome();

    expect(await screen.findByRole('tab', { name: 'Zadania', selected: true })).toBeInTheDocument();
    expect(await screen.findByText('1. Skracacz linków')).toBeInTheDocument();
    const [solved, tried, fresh] = rows();
    expect(within(solved!).getByText('Rozwiązane')).toBeInTheDocument();
    expect(within(solved!).getByText('System Design')).toBeInTheDocument();
    expect(within(solved!).getByText('Junior')).toBeInTheDocument();
    expect(within(solved!).getByText('66/100')).toBeInTheDocument();
    expect(within(tried!).getByText('Próbowane')).toBeInTheDocument();
    expect(within(tried!).getByText('—')).toBeInTheDocument();
    expect(within(fresh!).getByText('Nowe')).toBeInTheDocument();
  });

  it('counts the solved tasks of all tasks: "Rozwiązane 1 z 3"', async () => {
    stubHome();
    renderHome();

    expect(await screen.findByText('Rozwiązane 1 z 3')).toBeInTheDocument();
  });

  it('loads every page of the task list', async () => {
    const [first, ...rest] = testTasks;
    stubHome({
      'GET /api/tasks/available?page=1&limit=100': () => jsonResponse(200, { items: [first], total: 3, page: 1, limit: 100 }),
      'GET /api/tasks/available?page=2&limit=100': () => jsonResponse(200, { items: rest, total: 3, page: 2, limit: 100 }),
    });
    renderHome();

    expect(await screen.findByText('3. Rezerwacja wizyt')).toBeInTheDocument();
    expect(rows()).toHaveLength(3);
  });

  it('filters by mode, level and status', async () => {
    stubHome();
    renderHome();
    await screen.findByText('1. Skracacz linków');

    fireEvent.change(screen.getByLabelText('Poziom'), { target: { value: 'SENIOR' } });
    expect(rows().map((row) => within(row).getAllByRole('cell')[1]?.textContent)).toEqual(['2. Czat dla zespołów']);

    fireEvent.change(screen.getByLabelText('Poziom'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'NEW' } });
    expect(rows().map((row) => within(row).getAllByRole('cell')[1]?.textContent)).toEqual(['3. Rezerwacja wizyt']);

    fireEvent.change(screen.getByLabelText('Status'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Tryb'), { target: { value: 'SYSTEM_DESIGN' } });
    expect(rows()).toHaveLength(3);
  });

  it('searches in the title and the text', async () => {
    stubHome();
    renderHome();
    await screen.findByText('1. Skracacz linków');

    fireEvent.change(screen.getByLabelText('Szukaj zadania'), { target: { value: 'czat' } });
    expect(rows()).toHaveLength(1);
    expect(screen.getByText('2. Czat dla zespołów')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Szukaj zadania'), { target: { value: 'PACJENCI' } });
    expect(screen.getByText('3. Rezerwacja wizyt')).toBeInTheDocument();
    expect(rows()).toHaveLength(1);
  });

  it('shows "Brak zadań dla tych filtrów." when nothing matches', async () => {
    stubHome();
    renderHome();
    await screen.findByText('1. Skracacz linków');

    fireEvent.change(screen.getByLabelText('Szukaj zadania'), { target: { value: 'nie ma takiego zadania' } });

    expect(screen.getByText('Brak zadań dla tych filtrów.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Losuj z listy' })).toBeDisabled();
  });

  it('"Losuj z listy" opens the task dialog of a random task from the filtered list', async () => {
    stubHome();
    vi.spyOn(Math, 'random').mockReturnValue(0.99);
    renderHome();
    await screen.findByText('1. Skracacz linków');
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'NEW' } });
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Poziom'), { target: { value: 'JUNIOR' } });

    fireEvent.click(screen.getByRole('button', { name: 'Losuj z listy' }));

    expect(within(screen.getByRole('dialog')).getByRole('heading', { name: '1. Skracacz linków' })).toBeInTheDocument();
  });

  it('opens the task dialog when the user clicks a task', async () => {
    stubHome();
    renderHome();

    fireEvent.click(await screen.findByRole('button', { name: '3. Rezerwacja wizyt' }));

    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByRole('heading', { name: '3. Rezerwacja wizyt' })).toBeInTheDocument();
    expect(within(dialog).getByText('Pacjenci rezerwują wizyty.')).toBeInTheDocument();
  });

  it('keeps the filters and does not load the list again after a visit to "Szybki start"', async () => {
    const fetch = stubHome();
    renderHome();
    await screen.findByText('1. Skracacz linków');
    fireEvent.change(screen.getByLabelText('Poziom'), { target: { value: 'SENIOR' } });

    fireEvent.click(screen.getByRole('tab', { name: 'Szybki start' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Zadania' }));

    expect(screen.getByLabelText('Poziom')).toHaveValue('SENIOR');
    expect(rows()).toHaveLength(1);
    expect(fetch.mock.calls.filter(([url]) => url.startsWith('/api/tasks/available'))).toHaveLength(1);
  });

  it('shows an error when the list cannot be loaded', async () => {
    stubHome({ 'GET /api/tasks/available?page=1&limit=100': () => jsonResponse(500, { statusCode: 500 }) });
    renderHome();

    expect(await screen.findByText('Nie udało się wczytać zadań. Odśwież stronę.')).toBeInTheDocument();
  });
});
