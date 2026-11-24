import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useParams } from 'react-router';
import { afterEach, vi } from 'vitest';
import { jsonResponse, stubFetch, testModes, testUser } from '../test-helpers';
import { HomePage } from './HomePage';

afterEach(() => {
  vi.unstubAllGlobals();
});

function SessionRoute() {
  const { id } = useParams();
  return <p>Sesja {id}</p>;
}

/** The JSON body of the POST request sent through a stubbed fetch. */
function postedBody(fetch: ReturnType<typeof stubFetch>): unknown {
  const body = fetch.mock.calls.find(([, init]) => init?.method === 'POST')?.[1]?.body;
  return typeof body === 'string' ? JSON.parse(body) : undefined;
}

function renderHome() {
  render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route path="/" element={<HomePage user={testUser} onLogout={() => Promise.resolve()} onUserChange={() => undefined} onAccountDeleted={() => undefined} />} />
        <Route path="/sessions/:id" element={<SessionRoute />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('HomePage quick start', () => {
  it('shows System Design with its phases and time from GET /api/modes, and the three levels', async () => {
    stubFetch({ 'GET /api/modes': () => jsonResponse(200, testModes) });

    renderHome();

    expect(await screen.findByText('System Design')).toBeInTheDocument();
    expect(screen.getByText('Projekt systemu · 15 min')).toBeInTheDocument();
    for (const level of ['Junior', 'Mid', 'Senior']) {
      expect(screen.getByRole('radio', { name: level })).toBeInTheDocument();
    }
  });

  it('creates a System Design session with the chosen level and opens it', async () => {
    const fetch = stubFetch({
      'GET /api/modes': () => jsonResponse(200, testModes),
      'POST /api/sessions': () => jsonResponse(201, { id: 'new-session' }),
    });
    renderHome();

    fireEvent.click(await screen.findByRole('radio', { name: 'Senior' }));
    fireEvent.click(screen.getByRole('button', { name: 'Wylosuj i zacznij' }));

    expect(await screen.findByText('Sesja new-session')).toBeInTheDocument();
    expect(postedBody(fetch)).toEqual({ mode: 'SYSTEM_DESIGN', level: 'SENIOR' });
  });

  it('opens the active session when the create answers 409', async () => {
    stubFetch({
      'GET /api/modes': () => jsonResponse(200, testModes),
      'POST /api/sessions': () =>
        jsonResponse(409, { statusCode: 409, message: 'An active session exists', activeSessionId: 'active-1' }),
    });
    renderHome();

    fireEvent.click(await screen.findByRole('button', { name: 'Wylosuj i zacznij' }));

    expect(await screen.findByText('Sesja active-1')).toBeInTheDocument();
  });

  it('shows "Brak zadań dla tego trybu i poziomu." when the create answers 404', async () => {
    stubFetch({
      'GET /api/modes': () => jsonResponse(200, testModes),
      'POST /api/sessions': () => jsonResponse(404, { statusCode: 404, message: 'no task' }),
    });
    renderHome();

    fireEvent.click(await screen.findByRole('button', { name: 'Wylosuj i zacznij' }));

    expect(await screen.findByText('Brak zadań dla tego trybu i poziomu.')).toBeInTheDocument();
  });

  it('uses MID as the default level', async () => {
    const fetch = stubFetch({
      'GET /api/modes': () => jsonResponse(200, testModes),
      'POST /api/sessions': () => jsonResponse(201, { id: 's' }),
    });
    renderHome();

    expect(await screen.findByRole('radio', { name: 'Mid' })).toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: 'Wylosuj i zacznij' }));
    await screen.findByText('Sesja s');
    expect(postedBody(fetch)).toEqual({ mode: 'SYSTEM_DESIGN', level: 'MID' });
  });
});
