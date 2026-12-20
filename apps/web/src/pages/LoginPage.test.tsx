import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, vi } from 'vitest';
import { jsonResponse, sentBody, stubFetch, testUser } from '../test-helpers';
import { LoginPage } from './LoginPage';

afterEach(() => {
  vi.unstubAllGlobals();
});

function type(label: string, value: string): void {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

/** The error text linked to a field with aria-describedby. */
function errorOf(label: string): string | null {
  const id = screen.getByLabelText(label).getAttribute('aria-describedby');
  return id ? (document.getElementById(id)?.textContent ?? null) : null;
}

describe('LoginPage', () => {
  it('shows a notice as a toast, for example after an account delete (spec 001/R13)', () => {
    render(<LoginPage onLoggedIn={vi.fn()} notice="Konto zostało usunięte." />);

    expect(screen.getByRole('status')).toHaveTextContent('Konto zostało usunięte.');
  });

  it('shows no toast without a notice', () => {
    render(<LoginPage onLoggedIn={vi.fn()} />);

    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  describe('Logowanie tab', () => {
    it('shows a wrong password error in Polish under the password field', async () => {
      stubFetch({
        'POST /api/auth/login': () =>
          jsonResponse(401, { statusCode: 401, error: 'Unauthorized', message: 'Wrong email or password' }),
      });
      const onLoggedIn = vi.fn();
      render(<LoginPage onLoggedIn={onLoggedIn} />);

      type('E-mail', 'anna@example.com');
      type('Hasło', 'wrong password');
      fireEvent.click(screen.getByRole('button', { name: 'Zaloguj się' }));

      expect(await screen.findByText('Nieprawidłowy e-mail lub hasło.')).toBeInTheDocument();
      expect(errorOf('Hasło')).toBe('Nieprawidłowy e-mail lub hasło.');
      expect(onLoggedIn).not.toHaveBeenCalled();
    });

    it('shows a Polish message when there are too many login attempts', async () => {
      stubFetch({
        'POST /api/auth/login': () =>
          jsonResponse(429, {
            statusCode: 429,
            error: 'Too Many Requests',
            message: 'Too many login attempts',
          }),
      });
      const onLoggedIn = vi.fn();
      render(<LoginPage onLoggedIn={onLoggedIn} />);

      type('E-mail', 'anna@example.com');
      type('Hasło', 'correct horse 42');
      fireEvent.click(screen.getByRole('button', { name: 'Zaloguj się' }));

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Za dużo prób logowania. Spróbuj ponownie za minutę.',
      );
      expect(onLoggedIn).not.toHaveBeenCalled();
    });

    it('sends email and password and passes the user on', async () => {
      const fetch = stubFetch({ 'POST /api/auth/login': () => jsonResponse(200, testUser) });
      const onLoggedIn = vi.fn();
      render(<LoginPage onLoggedIn={onLoggedIn} />);

      type('E-mail', 'anna@example.com');
      type('Hasło', 'correct horse 42');
      fireEvent.click(screen.getByRole('button', { name: 'Zaloguj się' }));

      await vi.waitFor(() => expect(onLoggedIn).toHaveBeenCalledWith(testUser));
      expect(sentBody(fetch)).toEqual({
        email: 'anna@example.com',
        password: 'correct horse 42',
      });
    });

    it('shows the wrong password error when the API rejects a too long password', async () => {
      stubFetch({
        'POST /api/auth/login': () =>
          jsonResponse(400, {
            statusCode: 400,
            error: 'Bad Request',
            message: 'Validation failed',
            details: [{ field: 'password', message: 'must have 1 to 72 characters' }],
          }),
      });
      render(<LoginPage onLoggedIn={vi.fn()} />);

      type('E-mail', 'anna@example.com');
      type('Hasło', 'x'.repeat(80));
      fireEvent.click(screen.getByRole('button', { name: 'Zaloguj się' }));

      expect(await screen.findByText('Nieprawidłowy e-mail lub hasło.')).toBeInTheDocument();
    });

    it('checks the fields before sending and shows the errors under them', () => {
      const fetch = stubFetch({});
      render(<LoginPage onLoggedIn={vi.fn()} />);

      type('E-mail', 'not-an-email');
      fireEvent.click(screen.getByRole('button', { name: 'Zaloguj się' }));

      expect(errorOf('E-mail')).toBe('Podaj poprawny adres e-mail.');
      expect(errorOf('Hasło')).toBe('Podaj hasło.');
      expect(fetch).not.toHaveBeenCalled();
    });
  });

  describe('Rejestracja tab', () => {
    function openRegistration(): void {
      fireEvent.click(screen.getByRole('tab', { name: 'Rejestracja' }));
    }

    it('checks the display name, email and password length before sending', () => {
      const fetch = stubFetch({});
      render(<LoginPage onLoggedIn={vi.fn()} />);
      openRegistration();

      type('Imię i nazwisko', '');
      type('E-mail', 'anna@example');
      type('Hasło', 'short');
      fireEvent.click(screen.getByRole('button', { name: 'Załóż konto' }));

      expect(errorOf('Imię i nazwisko')).toBe('Podaj imię (od 1 do 40 znaków).');
      expect(errorOf('E-mail')).toBe('Podaj poprawny adres e-mail.');
      expect(errorOf('Hasło')).toBe('Hasło musi mieć od 8 do 72 znaków.');
      expect(fetch).not.toHaveBeenCalled();
    });

    it('shows "email taken" under the email field when the API returns 409', async () => {
      stubFetch({
        'POST /api/auth/register': () =>
          jsonResponse(409, { statusCode: 409, error: 'Conflict', message: 'Email is already taken' }),
      });
      render(<LoginPage onLoggedIn={vi.fn()} />);
      openRegistration();

      type('Imię i nazwisko', 'Anna Nowak');
      type('E-mail', 'anna@example.com');
      type('Hasło', 'correct horse 42');
      fireEvent.click(screen.getByRole('button', { name: 'Załóż konto' }));

      expect(await screen.findByText('Ten adres e-mail jest już zajęty.')).toBeInTheDocument();
      expect(errorOf('E-mail')).toBe('Ten adres e-mail jest już zajęty.');
    });

    it('shows API validation details in Polish under their fields', async () => {
      stubFetch({
        'POST /api/auth/register': () =>
          jsonResponse(400, {
            statusCode: 400,
            error: 'Bad Request',
            message: 'Validation failed',
            details: [{ field: 'email', message: 'must be an email' }],
          }),
      });
      render(<LoginPage onLoggedIn={vi.fn()} />);
      openRegistration();

      type('Imię i nazwisko', 'Anna Nowak');
      type('E-mail', 'anna@example.com');
      type('Hasło', 'correct horse 42');
      fireEvent.click(screen.getByRole('button', { name: 'Załóż konto' }));

      expect(await screen.findByText('Podaj poprawny adres e-mail.')).toBeInTheDocument();
    });

    it('registers and passes the new user on', async () => {
      const fetch = stubFetch({ 'POST /api/auth/register': () => jsonResponse(201, testUser) });
      const onLoggedIn = vi.fn();
      render(<LoginPage onLoggedIn={onLoggedIn} />);
      openRegistration();

      type('Imię i nazwisko', ' Anna Nowak ');
      type('E-mail', 'anna@example.com');
      type('Hasło', 'correct horse 42');
      fireEvent.click(screen.getByRole('button', { name: 'Załóż konto' }));

      await vi.waitFor(() => expect(onLoggedIn).toHaveBeenCalledWith(testUser));
      expect(sentBody(fetch)).toEqual({
        displayName: 'Anna Nowak',
        email: 'anna@example.com',
        password: 'correct horse 42',
      });
    });
  });
});
