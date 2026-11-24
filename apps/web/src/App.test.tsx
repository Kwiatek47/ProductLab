import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, vi } from 'vitest';
import { App } from './App';
import { jsonResponse, stubFetch, testUser } from './test-helpers';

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
    stubFetch({ 'GET /api/auth/me': () => jsonResponse(200, testUser) });

    render(<App />);

    expect(await screen.findByRole('button', { name: 'Wyloguj' })).toBeInTheDocument();
    expect(screen.getByText('AN')).toBeInTheDocument();
  });

  it('returns to the login page after "Wyloguj"', async () => {
    const fetch = stubFetch({
      'GET /api/auth/me': () => jsonResponse(200, testUser),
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
    });
    render(<App />);

    fireEvent.change(await screen.findByLabelText('E-mail'), { target: { value: testUser.email } });
    fireEvent.change(screen.getByLabelText('Hasło'), { target: { value: 'correct horse 42' } });
    fireEvent.click(screen.getByRole('button', { name: 'Zaloguj się' }));

    expect(await screen.findByRole('button', { name: 'Wyloguj' })).toBeInTheDocument();
    expect(window.location.pathname).toBe('/');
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
