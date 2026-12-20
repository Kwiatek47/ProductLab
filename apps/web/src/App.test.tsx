import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    expect(fetch).toHaveBeenCalledWith('/api/auth/logout', expect.objectContaining({ method: 'POST' }));
  });

  it('shows the login page without an error when a request still running at logout ends with 401', async () => {
    let finishTasks: (response: Response) => void = () => undefined;
    let finishLogout: (response: Response) => void = () => undefined;
    stubFetch({
      'GET /api/auth/me': () => jsonResponse(200, testUser),
      'GET /api/modes': modes,
      'GET /api/sessions?status=CREATED,IN_PROGRESS&limit=1': () => jsonResponse(200, { items: [], total: 0, page: 1, limit: 1 }),
      'GET /api/tasks/available?page=1&limit=100': () => new Promise<Response>((resolve) => (finishTasks = resolve)),
      'POST /api/auth/logout': () => new Promise<Response>((resolve) => (finishLogout = resolve)),
    });
    render(<App />);
    expect(await screen.findByText('Ładowanie zadań…')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Wyloguj' }));
    await act(async () => {
      finishTasks(jsonResponse(401, { statusCode: 401, error: 'Unauthorized', message: 'Unauthorized' }));
      await Promise.resolve();
    });
    await act(async () => {
      finishLogout(new Response(null, { status: 204 }));
      await Promise.resolve();
    });

    expect(await screen.findByRole('tab', { name: 'Logowanie' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByText(/Nie udało się/)).not.toBeInTheDocument();
  });

  it('aborts the requests still running at logout, so a late 401 does not log out the next login', async () => {
    const taskRequests: ((response: Response) => void)[] = [];
    const fetch = stubFetch({
      'GET /api/auth/me': () => jsonResponse(200, testUser),
      'GET /api/modes': modes,
      'GET /api/sessions?status=CREATED,IN_PROGRESS&limit=1': () => jsonResponse(200, { items: [], total: 0, page: 1, limit: 1 }),
      'GET /api/tasks/available?page=1&limit=100': () => new Promise<Response>((resolve) => taskRequests.push(resolve)),
      'POST /api/auth/logout': () => new Response(null, { status: 204 }),
      'POST /api/auth/login': () => jsonResponse(200, testUser),
    });
    render(<App />);
    expect(await screen.findByText('Ładowanie zadań…')).toBeInTheDocument();
    // The loading text can show before the task request starts; on a slow CI machine it did.
    await waitFor(() => expect(taskRequests).toHaveLength(1));

    fireEvent.click(screen.getByRole('button', { name: 'Wyloguj' }));
    expect(await screen.findByRole('tab', { name: 'Logowanie' })).toBeInTheDocument();
    const tasksCall = fetch.mock.calls.find(([url]) => url === '/api/tasks/available?page=1&limit=100');
    expect(tasksCall?.[1]?.signal?.aborted).toBe(true);

    fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: testUser.email } });
    fireEvent.change(screen.getByLabelText('Hasło'), { target: { value: 'correct horse 42' } });
    fireEvent.click(screen.getByRole('button', { name: 'Zaloguj się' }));
    expect(await screen.findByRole('button', { name: 'Wyloguj' })).toBeInTheDocument();
    await act(async () => {
      taskRequests[0]?.(jsonResponse(401, { statusCode: 401, error: 'Unauthorized', message: 'Unauthorized' }));
      await Promise.resolve();
    });

    expect(screen.getByRole('button', { name: 'Wyloguj' })).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Logowanie' })).not.toBeInTheDocument();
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

  it('changes the display name in the profile dialog opened from the initials', async () => {
    stubFetch({
      'GET /api/auth/me': () => jsonResponse(200, testUser),
      'GET /api/modes': modes,
      'PUT /api/users/me': () => jsonResponse(200, { ...testUser, displayName: 'Jan Kowalski' }),
    });
    render(<App />);

    fireEvent.click(await screen.findByRole('button', { name: 'Profil: Anna Nowak' }));
    const dialog = screen.getByRole('dialog', { name: 'Profil' });
    fireEvent.change(within(dialog).getByLabelText('Imię i nazwisko'), { target: { value: 'Jan Kowalski' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Zapisz' }));

    expect(await screen.findByRole('button', { name: 'Profil: Jan Kowalski' })).toHaveTextContent('JK');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Witaj, Jan Kowalski!' })).toBeInTheDocument();
  });

  it('quick start follows the default language saved in the profile (spec 003/R6)', async () => {
    stubFetch({
      'GET /api/auth/me': () => jsonResponse(200, testUser),
      'GET /api/modes': modes,
      'PUT /api/users/me': () => jsonResponse(200, { ...testUser, defaultLanguage: 'EN' }),
    });
    render(<App />);
    fireEvent.click(await screen.findByRole('tab', { name: 'Szybki start' }));
    expect(screen.getByRole('radio', { name: 'polski' })).toBeChecked();

    fireEvent.click(screen.getByRole('button', { name: 'Profil: Anna Nowak' }));
    const dialog = screen.getByRole('dialog', { name: 'Profil' });
    fireEvent.change(within(dialog).getByLabelText('Domyślny język rozmowy'), { target: { value: 'EN' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Zapisz' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByRole('radio', { name: 'angielski' })).toBeChecked();
  });

  it('aborts the requests still running at account delete, so a late 401 does not log out the next login', async () => {
    const taskRequests: ((response: Response) => void)[] = [];
    const fetch = stubFetch({
      'GET /api/auth/me': () => jsonResponse(200, testUser),
      'GET /api/modes': modes,
      'GET /api/sessions?status=CREATED,IN_PROGRESS&limit=1': () => jsonResponse(200, { items: [], total: 0, page: 1, limit: 1 }),
      'GET /api/tasks/available?page=1&limit=100': () => new Promise<Response>((resolve) => taskRequests.push(resolve)),
      'DELETE /api/users/me': () => new Response(null, { status: 204 }),
      'POST /api/auth/login': () => jsonResponse(200, testUser),
    });
    render(<App />);
    expect(await screen.findByText('Ładowanie zadań…')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Profil: Anna Nowak' }));
    fireEvent.click(screen.getByRole('button', { name: 'Usuń konto' }));
    fireEvent.click(screen.getByRole('button', { name: 'Tak, usuń konto' }));
    expect(await screen.findByRole('tab', { name: 'Logowanie' })).toBeInTheDocument();
    const tasksCall = fetch.mock.calls.find(([url]) => url === '/api/tasks/available?page=1&limit=100');
    expect(tasksCall?.[1]?.signal?.aborted).toBe(true);

    fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: testUser.email } });
    fireEvent.change(screen.getByLabelText('Hasło'), { target: { value: 'correct horse 42' } });
    fireEvent.click(screen.getByRole('button', { name: 'Zaloguj się' }));
    expect(await screen.findByRole('button', { name: 'Wyloguj' })).toBeInTheDocument();
    await act(async () => {
      taskRequests[0]?.(jsonResponse(401, { statusCode: 401, error: 'Unauthorized', message: 'Unauthorized' }));
      await Promise.resolve();
    });

    expect(screen.getByRole('button', { name: 'Wyloguj' })).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Logowanie' })).not.toBeInTheDocument();
  });

  it('deletes the account after confirmation and ends on the login page', async () => {
    const fetch = stubFetch({
      'GET /api/auth/me': () => jsonResponse(200, testUser),
      'GET /api/modes': modes,
      'DELETE /api/users/me': () => new Response(null, { status: 204 }),
    });
    render(<App />);

    fireEvent.click(await screen.findByRole('button', { name: 'Profil: Anna Nowak' }));
    fireEvent.click(screen.getByRole('button', { name: 'Usuń konto' }));
    expect(fetch).not.toHaveBeenCalledWith('/api/users/me', expect.objectContaining({ method: 'DELETE' }));
    fireEvent.click(screen.getByRole('button', { name: 'Tak, usuń konto' }));

    expect(await screen.findByRole('tab', { name: 'Logowanie' })).toBeInTheDocument();
    expect(window.location.pathname).toBe('/login');
    expect(screen.getByRole('status')).toHaveTextContent('Konto zostało usunięte.');
    expect(fetch).toHaveBeenCalledWith('/api/users/me', expect.objectContaining({ method: 'DELETE' }));
  });

  it('shows "Konto zostało usunięte." only once, not again after Back opens the login page again', async () => {
    stubFetch({
      'GET /api/auth/me': () => jsonResponse(200, testUser),
      'GET /api/modes': modes,
      'DELETE /api/users/me': () => new Response(null, { status: 204 }),
    });
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Profil: Anna Nowak' }));
    fireEvent.click(screen.getByRole('button', { name: 'Usuń konto' }));
    fireEvent.click(screen.getByRole('button', { name: 'Tak, usuń konto' }));
    expect(await screen.findByText('Konto zostało usunięte.')).toBeInTheDocument();

    act(() => {
      window.history.pushState(null, '', '/admin');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });

    expect(await screen.findByRole('tab', { name: 'Logowanie' })).toBeInTheDocument();
    expect(window.location.pathname).toBe('/login');
    expect(screen.queryByText('Konto zostało usunięte.')).not.toBeInTheDocument();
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

  it('opens the session details at /sessions/:id/details (spec 008/R2)', async () => {
    stubFetch({
      'GET /api/auth/me': () => jsonResponse(200, testUser),
      'GET /api/sessions/session-1': () => jsonResponse(200, { ...createdState, status: 'ABANDONED' }),
    });
    window.history.replaceState(null, '', '/sessions/session-1/details');

    render(<App />);

    expect(await screen.findByRole('heading', { name: 'Rozmowa i tablice' })).toBeInTheDocument();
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
      'GET /api/users?page=1&limit=20': () => jsonResponse(200, { items: [], total: 0, page: 1, limit: 20 }),
    });
    window.history.replaceState(null, '', '/admin');

    render(<App />);

    expect(await screen.findByRole('heading', { name: 'Panel admina' })).toBeInTheDocument();
    expect(window.location.pathname).toBe('/admin');
  });

  it('opens the admin panel from the "Panel admina" link on the home page', async () => {
    const emptyPage = (limit: number) => () => jsonResponse(200, { items: [], total: 0, page: 1, limit });
    stubFetch({
      'GET /api/auth/me': () => jsonResponse(200, { ...testUser, role: 'ADMIN' }),
      'GET /api/modes': modes,
      'GET /api/tasks/available?page=1&limit=100': emptyPage(100),
      'GET /api/sessions?status=CREATED,IN_PROGRESS&limit=1': emptyPage(1),
      'GET /api/tasks?archived=false&limit=1': emptyPage(1),
      'GET /api/tasks?archived=false&page=1&limit=20': emptyPage(20),
      'GET /api/users?page=1&limit=20': emptyPage(20),
    });
    render(<App />);

    fireEvent.click(await screen.findByRole('link', { name: 'Panel admina' }));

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
    expect(fetch.mock.calls.map(([url]) => url)).not.toContain('/api/users?page=1&limit=20');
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
