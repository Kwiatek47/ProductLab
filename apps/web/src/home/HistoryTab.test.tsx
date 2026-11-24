import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, vi } from 'vitest';
import type { Page, SessionListItem, SessionStatus } from '../api';
import { HomePage } from '../pages/HomePage';
import { jsonResponse, testUser } from '../test-helpers';
import { HISTORY_URL, renderHome, stubHome } from './home-test-helpers';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function item(id: string, status: SessionStatus, overallScore: number | null = null): SessionListItem {
  return {
    id,
    status,
    mode: 'SYSTEM_DESIGN',
    level: 'MID',
    language: 'PL',
    createdAt: '2026-11-24T12:00:00.000Z',
    task: { id: 'task-1', number: 1, title: 'Skracacz linków' },
    overallScore,
  };
}

function history(items: SessionListItem[], total = items.length, pageNumber = 1): Page<SessionListItem> {
  return { items, total, page: pageNumber, limit: 20 };
}

function historyItems(): HTMLElement[] {
  return within(screen.getByRole('list', { name: 'Historia sesji' })).getAllByRole('listitem');
}

/** Only the label of a history item: the task list and the filter have the same texts. */
const LABEL = { selector: '[data-testid="session-label"]' };

/** The home page opened on the "Historia" tab, as after a delete: one history request, no refresh on open. */
function renderHistory() {
  render(
    <MemoryRouter initialEntries={[{ pathname: '/', state: { tab: 'history' } }]}>
      <HomePage user={testUser} onLogout={() => Promise.resolve()} onUserChange={() => undefined} onAccountDeleted={() => undefined} />
    </MemoryRouter>,
  );
}

async function openHistory() {
  fireEvent.click(await screen.findByRole('tab', { name: 'Historia' }));
}

describe('Home page, tab "Historia" (spec 008/R1, UI)', () => {
  it('lists each session with task, mode, level, date and the label of its status (008/A6)', async () => {
    stubHome({
      [HISTORY_URL]: () =>
        jsonResponse(
          200,
          history([
            item('s1', 'COMPLETED', 66),
            item('s2', 'EVALUATING'),
            item('s3', 'EVALUATION_FAILED'),
            item('s4', 'ABANDONED'),
            item('s5', 'IN_PROGRESS'),
            item('s6', 'CREATED'),
          ]),
        ),
    });
    renderHome();
    await openHistory();

    await screen.findByRole('list', { name: 'Historia sesji' });
    const items = historyItems();
    expect(items).toHaveLength(6);
    expect(within(items[0]!).getByText('1. Skracacz linków')).toBeInTheDocument();
    expect(within(items[0]!).getByText(/System Design · Mid · 24 lis 2026/)).toBeInTheDocument();
    expect(items.map((element) => within(element).getByTestId('session-label').textContent)).toEqual([
      '66/100',
      'Oceniamy',
      'Ocena nieudana',
      'Porzucona',
      'W trakcie',
      'Nierozpoczęta',
    ]);
  });

  it('asks for the chosen status and starts again on the first page', async () => {
    const fetch = stubHome({
      [HISTORY_URL]: () => jsonResponse(200, history([item('s1', 'COMPLETED', 66)], 21)),
      'GET /api/sessions?page=2&limit=20': () => jsonResponse(200, history([item('s21', 'COMPLETED', 50)], 21, 2)),
      'GET /api/sessions?page=1&limit=20&status=ABANDONED': () => jsonResponse(200, history([item('s4', 'ABANDONED')])),
    });
    renderHome();
    await openHistory();
    fireEvent.click(await screen.findByRole('button', { name: 'Starsze' }));
    await screen.findByText('50/100', LABEL);

    fireEvent.change(screen.getByLabelText('Status sesji'), { target: { value: 'ABANDONED' } });

    expect(await screen.findByText('Porzucona', LABEL)).toBeInTheDocument();
    expect(historyItems()).toHaveLength(1);
    expect(fetch).toHaveBeenCalledWith('/api/sessions?page=1&limit=20&status=ABANDONED', expect.anything());
  });

  it('shows the pages: "Starsze" loads the next page and "Nowsze" the one before (008/R1)', async () => {
    stubHome({
      [HISTORY_URL]: () => jsonResponse(200, history([item('s1', 'COMPLETED', 66)], 21)),
      'GET /api/sessions?page=2&limit=20': () => jsonResponse(200, history([item('s21', 'COMPLETED', 50)], 21, 2)),
    });
    renderHome();
    await openHistory();

    expect(await screen.findByText('Strona 1 z 2')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Nowsze' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Starsze' }));
    expect(await screen.findByText('50/100', LABEL)).toBeInTheDocument();
    expect(screen.getByText('Strona 2 z 2')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Starsze' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Nowsze' }));
    expect(await screen.findByText('66/100', LABEL)).toBeInTheDocument();
  });

  it('has no page buttons when all sessions fit on one page', async () => {
    stubHome({ [HISTORY_URL]: () => jsonResponse(200, history([item('s1', 'COMPLETED', 66)])) });
    renderHome();
    await openHistory();

    await screen.findByText('66/100', LABEL);
    expect(screen.queryByRole('navigation', { name: 'Strony historii' })).not.toBeInTheDocument();
  });

  it('says that there are no sessions yet and opens quick start (spec 008, "Edge cases")', async () => {
    stubHome();
    renderHome();
    await openHistory();

    expect(await screen.findByText('Nie masz jeszcze żadnej sesji.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Szybki start' }));
    expect(screen.getByRole('tab', { name: 'Szybki start', selected: true })).toBeInTheDocument();
  });

  it('says that no session has the chosen status', async () => {
    stubHome({ 'GET /api/sessions?page=1&limit=20&status=CREATED': () => jsonResponse(200, history([])) });
    renderHome();
    await openHistory();

    fireEvent.change(await screen.findByLabelText('Status sesji'), { target: { value: 'CREATED' } });

    expect(await screen.findByText('Brak sesji o tym statusie.')).toBeInTheDocument();
  });

  it('opens the session screen of an item, which shows the result or the state (008/A6)', async () => {
    stubHome({ [HISTORY_URL]: () => jsonResponse(200, history([item('s1', 'COMPLETED', 66)])) });
    renderHome();
    await openHistory();

    fireEvent.click(await screen.findByRole('link', { name: /Skracacz linków/ }));

    expect(await screen.findByText('Sesja s1')).toBeInTheDocument();
  });

  it('shows an error when the history cannot be loaded', async () => {
    stubHome({ [HISTORY_URL]: () => jsonResponse(500, { statusCode: 500, error: 'Internal Server Error', message: 'x' }) });
    renderHome();
    await openHistory();

    expect(await screen.findByText('Nie udało się wczytać historii. Odśwież stronę.')).toBeInTheDocument();
  });

  it('fetches the page again every 10 seconds while an item is EVALUATING, and the result replaces "Oceniamy"', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let calls = 0;
    const fetch = stubHome({
      [HISTORY_URL]: () => {
        calls += 1;
        return jsonResponse(200, history([calls < 3 ? item('s2', 'EVALUATING') : item('s2', 'COMPLETED', 71)]));
      },
    });
    renderHistory();
    await screen.findByText('Oceniamy', LABEL);
    const historyCalls = () => fetch.mock.calls.filter(([url]) => url === '/api/sessions?page=1&limit=20').length;
    expect(historyCalls()).toBe(1);

    await vi.advanceTimersByTimeAsync(10_000);
    await vi.waitFor(() => expect(historyCalls()).toBe(2));
    expect(screen.getByText('Oceniamy', LABEL)).toBeInTheDocument();
    await vi.advanceTimersByTimeAsync(10_000);

    expect(await screen.findByText('71/100', LABEL)).toBeInTheDocument();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(historyCalls()).toBe(3);
  });

  it('keeps polling after a failed refresh while an item is EVALUATING', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let calls = 0;
    stubHome({
      [HISTORY_URL]: () => {
        calls += 1;
        if (calls === 2) return jsonResponse(500, { statusCode: 500, error: 'Internal Server Error', message: 'x' });
        return jsonResponse(200, history([calls < 3 ? item('s2', 'EVALUATING') : item('s2', 'COMPLETED', 71)]));
      },
    });
    renderHistory();
    await screen.findByText('Oceniamy', LABEL);

    await vi.advanceTimersByTimeAsync(10_000);
    expect(await screen.findByText('Nie udało się odświeżyć historii.')).toBeInTheDocument();
    await vi.advanceTimersByTimeAsync(10_000);

    expect(await screen.findByText('71/100', LABEL)).toBeInTheDocument();
    expect(screen.queryByText('Nie udało się odświeżyć historii.')).not.toBeInTheDocument();
  });

  it('goes back to the last page when the page it shows became empty', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let secondPageCalls = 0;
    stubHome({
      [HISTORY_URL]: () => jsonResponse(200, history([item('s1', 'COMPLETED', 66)], 21)),
      'GET /api/sessions?page=2&limit=20': () => {
        secondPageCalls += 1;
        // The only item of page 2 was deleted in another tab: the total fell to 20.
        return jsonResponse(200, secondPageCalls === 1 ? history([item('s21', 'EVALUATING')], 21, 2) : history([], 20, 2));
      },
    });
    renderHistory();
    fireEvent.click(await screen.findByRole('button', { name: 'Starsze' }));
    await screen.findByText('Oceniamy', LABEL);

    await vi.advanceTimersByTimeAsync(10_000);

    expect(await screen.findByText('66/100', LABEL)).toBeInTheDocument();
    expect(screen.queryByText('Nie masz jeszcze żadnej sesji.')).not.toBeInTheDocument();
  });

  it('does not poll while another tab is open, and loads the page again when "Historia" opens', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let calls = 0;
    const fetch = stubHome({
      [HISTORY_URL]: () => {
        calls += 1;
        return jsonResponse(200, history([calls === 1 ? item('s2', 'EVALUATING') : item('s2', 'COMPLETED', 71)]));
      },
    });
    renderHome();
    const historyCalls = () => fetch.mock.calls.filter(([url]) => url === '/api/sessions?page=1&limit=20').length;
    // The hidden panel is rendered too: wait until the first page is shown.
    await screen.findByText('Oceniamy', LABEL);
    expect(historyCalls()).toBe(1);

    await vi.advanceTimersByTimeAsync(30_000);
    expect(historyCalls()).toBe(1);
    await openHistory();

    expect(await screen.findByText('71/100', LABEL)).toBeInTheDocument();
    expect(historyCalls()).toBe(2);
  });

  it('opens on the "Historia" tab after a session delete, from the navigation state (008/A7)', async () => {
    stubHome();
    renderHistory();

    expect(await screen.findByRole('tab', { name: 'Historia', selected: true })).toBeInTheDocument();
  });
});
