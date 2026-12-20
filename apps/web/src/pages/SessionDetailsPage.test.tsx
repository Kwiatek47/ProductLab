import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, vi } from 'vitest';
import type { SessionDetails } from '../api';
import { jsonResponse, startedState, stubFetch } from '../test-helpers';
import { SessionDetailsPage } from './SessionDetailsPage';

const DETAILS_URL = 'GET /api/sessions/session-1';
const DELETE_URL = 'DELETE /api/sessions/session-1';

/* eslint-disable @typescript-eslint/no-unused-vars */
const { agentThinking, pendingPhaseProposal, voiceOutput, voiceAvailable, ...started } = startedState;
/* eslint-enable @typescript-eslint/no-unused-vars */

const completed: SessionDetails = {
  ...started,
  status: 'COMPLETED',
  endedAt: '2026-11-24T10:12:00.000Z',
  phases: started.phases.map((phase) => ({
    ...phase,
    status: 'DONE',
    endedAt: '2026-11-24T10:12:00.000Z',
    board: { nodes: [{ id: 'n1', type: 'service', position: { x: 0, y: 0 }, data: { text: 'Serwis linków' } }], edges: [] },
    boardVersion: 2,
  })),
  messages: [
    { id: 'm1', role: 'AGENT', source: 'TEXT', text: 'Od czego zaczniesz?', createdAt: '2026-11-24T10:00:00.000Z' },
    { id: 'm2', role: 'USER', source: 'VOICE', text: 'Od API.', createdAt: '2026-11-24T10:01:00.000Z' },
  ],
  requirements: [{ id: 'r1', text: 'Dodaj limit zapytań.', phaseId: 'phase-1', releasedAt: '2026-11-24T10:05:00.000Z' }],
  observations: [
    {
      id: 'o1',
      phaseId: 'phase-1',
      criterion: 'scaling',
      criterionName: 'Skalowanie',
      sentiment: 'POSITIVE',
      text: 'Dobry podział na serwisy.',
      createdAt: '2026-11-24T10:06:00.000Z',
    },
  ],
};

function HomeProbe() {
  const location = useLocation();
  const state = location.state as { tab?: string; notice?: string } | null;
  return (
    <p>
      Strona główna {state?.tab ?? ''} {state?.notice ?? ''}
    </p>
  );
}

function renderDetails() {
  render(
    <MemoryRouter initialEntries={['/sessions/session-1/details']}>
      <Routes>
        <Route path="/sessions/:id/details" element={<SessionDetailsPage />} />
        <Route path="/sessions/:id" element={<p>Ekran sesji</p>} />
        <Route path="/" element={<HomeProbe />} />
      </Routes>
    </MemoryRouter>,
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Session details (spec 008/R2, "Zobacz rozmowę i tablice")', () => {
  it('says that an ended session without live notes has no notes', async () => {
    stubFetch({ [DETAILS_URL]: () => jsonResponse(200, { ...completed, observations: [] }) });
    renderDetails();

    expect(await screen.findByText('Brak notatek w tej sesji.')).toBeInTheDocument();
    expect(screen.queryByText('Agent nie dodał jeszcze notatek.')).not.toBeInTheDocument();
  });

  it('says that an ended session without requirements got none (T25)', async () => {
    stubFetch({ [DETAILS_URL]: () => jsonResponse(200, { ...completed, requirements: [] }) });
    renderDetails();

    expect(await screen.findByText('Brak nowych wymagań w tej sesji.')).toBeInTheDocument();
    expect(screen.queryByText('Agent doda tu nowe wymagania w trakcie sesji.')).not.toBeInTheDocument();
  });

  it('says that a live session has no notes yet', async () => {
    stubFetch({ [DETAILS_URL]: () => jsonResponse(200, { ...started, observations: [] }) });
    renderDetails();

    expect(await screen.findByText('Agent nie dodał jeszcze notatek.')).toBeInTheDocument();
  });

  it('shows the conversation, the read-only board of each phase, the requirements and the live notes (008/A6)', async () => {
    stubFetch({ [DETAILS_URL]: () => jsonResponse(200, completed) });
    renderDetails();

    expect(await screen.findByRole('heading', { name: 'Rozmowa i tablice' })).toBeInTheDocument();
    expect(screen.getByText('3. Skracacz linków')).toBeInTheDocument();
    expect(screen.getByText(/System Design · Mid · język polski/)).toBeInTheDocument();
    const board = screen.getByRole('region', { name: 'Tablica: Projekt systemu' });
    expect(within(board).getByText('Serwis linków')).toBeInTheDocument();
    const conversation = screen.getByRole('region', { name: 'Rozmowa' });
    expect(within(conversation).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'Agent: Od czego zaczniesz?',
      'Ty: Od API.z nagrania głosowego',
    ]);
    expect(screen.getByText('Dodaj limit zapytań.')).toBeInTheDocument();
    expect(screen.getByText('Dobry podział na serwisy.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Wróć do wyniku' })).toHaveAttribute('href', '/sessions/session-1');
  });

  it('shows HTML in a message and in the task title as plain text, so no element is created (XSS)', async () => {
    const attack = '<img src=x onerror=alert(1)>';
    stubFetch({
      [DETAILS_URL]: () =>
        jsonResponse(200, {
          ...completed,
          task: { ...completed.task, title: attack },
          messages: [{ id: 'm1', role: 'USER', source: 'TEXT', text: attack, createdAt: '2026-11-24T10:01:00.000Z' }],
        }),
    });
    renderDetails();

    const conversation = await screen.findByRole('region', { name: 'Rozmowa' });
    expect(within(conversation).getByRole('listitem')).toHaveTextContent(`Ty: ${attack}`);
    expect(screen.getByText(`3. ${attack}`)).toBeInTheDocument();
    expect(document.querySelector('img')).toBeNull();
  });

  it('says that the session does not exist for a 404', async () => {
    stubFetch({ [DETAILS_URL]: () => jsonResponse(404, { statusCode: 404, error: 'Not Found', message: 'Session not found' }) });
    renderDetails();

    expect(await screen.findByText('Nie znaleziono sesji.')).toBeInTheDocument();
  });

  it('deletes the session after a confirmation that says it cannot be undone, then opens the history (008/A7)', async () => {
    const fetch = stubFetch({
      [DETAILS_URL]: () => jsonResponse(200, completed),
      [DELETE_URL]: () => new Response(null, { status: 204 }),
    });
    renderDetails();

    fireEvent.click(await screen.findByRole('button', { name: 'Usuń sesję' }));
    const dialog = screen.getByRole('dialog', { name: 'Usunąć sesję?' });
    expect(within(dialog).getByText(/Tej operacji nie można cofnąć/)).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalledWith('/api/sessions/session-1', expect.objectContaining({ method: 'DELETE' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Tak, usuń sesję' }));

    expect(await screen.findByText('Strona główna history Usunięto sesję.')).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith('/api/sessions/session-1', expect.objectContaining({ method: 'DELETE' }));
  });

  it('closes the confirmation with "Nie, wróć" and deletes nothing', async () => {
    const fetch = stubFetch({ [DETAILS_URL]: () => jsonResponse(200, completed) });
    renderDetails();

    fireEvent.click(await screen.findByRole('button', { name: 'Usuń sesję' }));
    fireEvent.click(screen.getByRole('button', { name: 'Nie, wróć' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('shows a message when the delete fails because the session is in progress (409)', async () => {
    stubFetch({
      [DETAILS_URL]: () => jsonResponse(200, completed),
      [DELETE_URL]: () => jsonResponse(409, { statusCode: 409, error: 'Conflict', message: 'A session in progress cannot be deleted' }),
    });
    renderDetails();

    fireEvent.click(await screen.findByRole('button', { name: 'Usuń sesję' }));
    fireEvent.click(screen.getByRole('button', { name: 'Tak, usuń sesję' }));

    expect(await screen.findByText('Nie można usunąć sesji, która trwa.')).toBeInTheDocument();
  });

  it('has no delete for a session in progress, and links back to the session, not to a result', async () => {
    stubFetch({ [DETAILS_URL]: () => jsonResponse(200, { ...completed, status: 'IN_PROGRESS' }) });
    renderDetails();

    await screen.findByRole('heading', { name: 'Rozmowa i tablice' });
    expect(screen.queryByRole('button', { name: 'Usuń sesję' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Wróć do sesji' })).toHaveAttribute('href', '/sessions/session-1');
    expect(screen.queryByRole('link', { name: 'Wróć do wyniku' })).not.toBeInTheDocument();
  });
});
