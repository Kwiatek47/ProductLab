import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, vi } from 'vitest';
import { App } from './App';
import { createdState, FakeSessionSocket, jsonResponse, stubFetch, testModes, testUser } from './test-helpers';

let socket: FakeSessionSocket;

vi.mock('./session-socket', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./session-socket')>()),
  openSessionSocket: () => socket,
}));

const modes = () => jsonResponse(200, testModes);

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

describe('App', () => {
  it('shows the login page at /login when GET /api/auth/me returns 401', async () => {
    stubFetch({ 'GET /api/auth/me': () => jsonResponse(401, { statusCode: 401 }) });

    render(<App />);

    expect(await screen.findByRole('tab', { name: 'Logowanie' })).toBeInTheDocument();
    expect(window.location.pathname).toBe('/login');
  });

  it('shows the home page with initials and "Wyloguj" for a logged-in user', async () => {
    stubFetch({ 'GET /api/auth/me': () => jsonResponse(200, testUser), 'GET /api/modes': modes });

    render(<App />);

    expect(await screen.findByRole('button', { name: 'Wyloguj' })).toBeInTheDocument();
    expect(screen.getByText('AN')).toBeInTheDocument();
  });

  it('returns to the login page after "Wyloguj"', async () => {
    const fetch = stubFetch({
      'GET /api/auth/me': () => jsonResponse(200, testUser),
      'GET /api/modes': modes,
      'POST /api/auth/logout': () => new Response(null, { status: 204 }),
    });
    render(<App />);

    fireEvent.click(await screen.findByRole('button', { name: 'Wyloguj' }));

    expect(await screen.findByRole('tab', { name: 'Logowanie' })).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith('/api/auth/logout', expect.objectContaining({ method: 'POST' }));
  });

  it('opens the home page after a successful login', async () => {
    stubFetch({
      'GET /api/auth/me': () => jsonResponse(401, { statusCode: 401 }),
      'POST /api/auth/login': () => jsonResponse(200, testUser),
      'GET /api/modes': modes,
    });
    render(<App />);

    fireEvent.change(await screen.findByLabelText('E-mail'), { target: { value: testUser.email } });
    fireEvent.change(screen.getByLabelText('Hasło'), { target: { value: 'correct horse 42' } });
    fireEvent.click(screen.getByRole('button', { name: 'Zaloguj się' }));

    expect(await screen.findByRole('button', { name: 'Wyloguj' })).toBeInTheDocument();
    expect(window.location.pathname).toBe('/');
  });

  it('opens the session screen at /sessions/:id and joins that session', async () => {
    socket = new FakeSessionSocket();
    socket.respond('session:join', () => createdState);
    stubFetch({ 'GET /api/auth/me': () => jsonResponse(200, testUser) });
    window.history.replaceState(null, '', '/sessions/session-1');

    render(<App />);
    await screen.findByText('Ładowanie sesji…');
    await act(() => socket.connect());

    expect(await screen.findByRole('button', { name: 'Zaczynamy' })).toBeInTheDocument();
    expect(socket.sent[0]).toEqual({ event: 'session:join', payload: { sessionId: 'session-1' } });
  });

  it('sends a visitor from /sessions/:id to /login', async () => {
    stubFetch({ 'GET /api/auth/me': () => jsonResponse(401, { statusCode: 401 }) });
    window.history.replaceState(null, '', '/sessions/session-1');

    render(<App />);

    expect(await screen.findByRole('tab', { name: 'Logowanie' })).toBeInTheDocument();
    expect(window.location.pathname).toBe('/login');
  });

  it('opens the admin panel at /admin for an admin', async () => {
    stubFetch({
      'GET /api/auth/me': () => jsonResponse(200, { ...testUser, role: 'ADMIN' }),
      'GET /api/modes': modes,
      'GET /api/tasks?archived=false&limit=1': () => jsonResponse(200, { items: [], total: 0, page: 1, limit: 1 }),
      'GET /api/tasks?archived=false&page=1&limit=20': () => jsonResponse(200, { items: [], total: 0, page: 1, limit: 20 }),
    });
    window.history.replaceState(null, '', '/admin');

    render(<App />);

    expect(await screen.findByRole('heading', { name: 'Panel admina' })).toBeInTheDocument();
    expect(window.location.pathname).toBe('/admin');
  });

  it('sends a USER from /admin to the home page without calling the admin api', async () => {
    const fetch = stubFetch({ 'GET /api/auth/me': () => jsonResponse(200, testUser), 'GET /api/modes': modes });
    window.history.replaceState(null, '', '/admin');

    render(<App />);

    expect(await screen.findByRole('button', { name: 'Wyloguj' })).toBeInTheDocument();
    expect(window.location.pathname).toBe('/');
    expect(screen.queryByRole('heading', { name: 'Panel admina' })).not.toBeInTheDocument();
    expect(fetch.mock.calls.map(([url]) => url)).not.toContain('/api/tasks?archived=false&limit=1');
  });

  it('shows a server error, not the login page, when GET /api/auth/me returns 503', async () => {
    stubFetch({ 'GET /api/auth/me': () => jsonResponse(503, { statusCode: 503 }) });

    render(<App />);

    expect(await screen.findByText('Brak połączenia z serwerem.')).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Logowanie' })).not.toBeInTheDocument();
  });

  it('shows an error when the server does not answer', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));

    render(<App />);

    expect(await screen.findByText('Brak połączenia z serwerem.')).toBeInTheDocument();
  });
});
