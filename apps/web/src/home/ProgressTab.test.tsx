import { fireEvent, screen, within } from '@testing-library/react';
import { afterEach, vi } from 'vitest';
import type { Progress } from '../api';
import { jsonResponse } from '../test-helpers';
import { emptyProgress, PROGRESS_URL, renderHome, stubHome } from './home-test-helpers';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const dates = ['2026-11-20T10:00:00.000Z', '2026-11-21T10:00:00.000Z', '2026-11-22T10:00:00.000Z'];
const scores = (values: number[]) => values.map((score, index) => ({ sessionId: `s${index + 1}`, date: dates[index]!, score }));

/** Results 58, 71 and 66 (spec 008/A4). */
const progress: Progress = {
  sessions: 3,
  averageScore: 65,
  scoreChange: 8,
  solvedTasks: 2,
  activeTasks: 6,
  criteria: [
    { key: 'components_responsibilities', name: 'Komponenty i odpowiedzialności', scores: scores([3, 4, 4]) },
    { key: 'scaling', name: 'Skalowanie', scores: scores([3, 4, 3]) },
    { key: 'requirement_reaction', name: 'Reakcja na nowe wymagania', scores: scores([4, 4, 2]) },
  ],
};

function openProgressTab() {
  fireEvent.click(screen.getByRole('tab', { name: 'Postępy' }));
  return screen.getByRole('tabpanel', { name: 'Postępy' });
}

function tile(panel: HTMLElement, label: string): string | null | undefined {
  return within(panel).getByText(label).closest('[data-tile]')?.querySelector('[data-value]')?.textContent;
}

describe('Home page, tab "Postępy" (spec 008/R4, UI)', () => {
  it('shows the tiles: sessions, average score, solved tasks "X/Y" and points since the first session (008/A8)', async () => {
    stubHome({ [PROGRESS_URL]: () => jsonResponse(200, progress) });
    renderHome();

    const panel = openProgressTab();

    expect(await within(panel).findByText('Sesje')).toBeInTheDocument();
    expect(tile(panel, 'Sesje')).toBe('3');
    expect(tile(panel, 'Średni wynik')).toBe('65/100');
    expect(tile(panel, 'Rozwiązane zadania')).toBe('2/6');
    expect(tile(panel, 'Punkty od pierwszej sesji')).toBe('+8');
  });

  it('shows a negative change with a minus sign', async () => {
    stubHome({ [PROGRESS_URL]: () => jsonResponse(200, { ...progress, scoreChange: -12 }) });
    renderHome();

    const panel = openProgressTab();

    await within(panel).findByText('Sesje');
    expect(tile(panel, 'Punkty od pierwszej sesji')).toBe('−12');
  });

  it('draws one trend line per criterion with its scores in session order, and a legend with the last score and the change', async () => {
    stubHome({ [PROGRESS_URL]: () => jsonResponse(200, progress) });
    renderHome();

    const panel = openProgressTab();

    const chart = await within(panel).findByRole('img', { name: /Kryteria w kolejnych sesjach \(1 do 5\)/ });
    expect(chart.querySelectorAll('[data-criterion]')).toHaveLength(3);
    expect(chart.querySelector('[data-criterion="scaling"]')?.getAttribute('data-scores')).toBe('3,4,3');
    const legend = within(panel).getByRole('list', { name: 'Legenda' });
    expect(within(legend).getByText('Skalowanie').closest('li')).toHaveTextContent('Skalowanie3/50');
    expect(within(legend).getByText('Komponenty i odpowiedzialności').closest('li')).toHaveTextContent('4/5+1');
    expect(within(legend).getByText('Reakcja na nowe wymagania').closest('li')).toHaveTextContent('2/5−2');
  });

  it('has a table with every score per criterion and session', async () => {
    stubHome({ [PROGRESS_URL]: () => jsonResponse(200, progress) });
    renderHome();

    const panel = openProgressTab();

    const table = await within(panel).findByRole('table', { name: 'Wyniki kryteriów w kolejnych sesjach' });
    const rows = within(table).getAllByRole('row');
    expect(rows.map((row) => row.textContent)).toEqual([
      'KryteriumSesja 1Sesja 2Sesja 3',
      'Komponenty i odpowiedzialności344',
      'Skalowanie343',
      'Reakcja na nowe wymagania442',
    ]);
  });

  it('leaves a gap for a session that has no score of the criterion', async () => {
    stubHome({
      [PROGRESS_URL]: () =>
        jsonResponse(200, {
          ...progress,
          sessions: 2,
          criteria: [
            { key: 'scaling', name: 'Skalowanie', scores: scores([3, 4]) },
            { key: 'user_understanding', name: 'Zrozumienie użytkownika', scores: [{ sessionId: 's2', date: dates[1]!, score: 5 }] },
          ],
        }),
    });
    renderHome();

    const panel = openProgressTab();

    const table = await within(panel).findByRole('table', { name: 'Wyniki kryteriów w kolejnych sesjach' });
    expect(within(table).getAllByRole('row').map((row) => row.textContent)).toEqual([
      'KryteriumSesja 1Sesja 2',
      'Skalowanie34',
      'Zrozumienie użytkownika—5',
    ]);
  });

  it('shows 0 in every tile and says there is no data yet without a COMPLETED session', async () => {
    stubHome();
    renderHome();

    const panel = openProgressTab();

    expect(await within(panel).findByText('Brak danych. Wykresy pojawią się po pierwszej ocenionej sesji.')).toBeInTheDocument();
    expect(tile(panel, 'Sesje')).toBe('0');
    expect(tile(panel, 'Średni wynik')).toBe('0/100');
    expect(tile(panel, 'Rozwiązane zadania')).toBe(`0/${emptyProgress.activeTasks}`);
    expect(tile(panel, 'Punkty od pierwszej sesji')).toBe('0');
    expect(within(panel).queryByRole('img')).not.toBeInTheDocument();
  });

  it('shows an error when the progress cannot be loaded', async () => {
    stubHome({ [PROGRESS_URL]: () => jsonResponse(500, { statusCode: 500, message: 'Internal server error' }) });
    renderHome();

    const panel = openProgressTab();

    expect(await within(panel).findByRole('alert')).toHaveTextContent('Nie udało się wczytać postępów. Odśwież stronę.');
  });
});
