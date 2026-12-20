import { useEffect, useId, useState, type FormEvent } from 'react';
import { api, ApiError, type User } from '../api';
import { ToastRegion } from '../components/Toast';
import { useToast } from '../components/use-toast';

type Mode = 'login' | 'register';
type Field = 'displayName' | 'email' | 'password';
type Errors = Partial<Record<Field | 'form', string>>;
type Values = Record<Field, string>;

const messages = {
  displayName: 'Podaj imię (od 1 do 40 znaków).',
  email: 'Podaj poprawny adres e-mail.',
  passwordLength: 'Hasło musi mieć od 8 do 72 znaków.',
  passwordMissing: 'Podaj hasło.',
  wrongCredentials: 'Nieprawidłowy e-mail lub hasło.',
  emailTaken: 'Ten adres e-mail jest już zajęty.',
  tooManyAttempts: 'Za dużo prób logowania. Spróbuj ponownie za minutę.',
  offline: 'Brak połączenia z serwerem.',
  unknown: 'Coś poszło nie tak. Spróbuj ponownie.',
};

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Rules of spec 001/R1, checked before the request. */
function validate(mode: Mode, values: Values): Errors {
  const errors: Errors = {};
  if (mode === 'register') {
    const name = values.displayName.trim();
    if (name.length < 1 || name.length > 40) errors.displayName = messages.displayName;
  }
  if (!emailPattern.test(values.email.trim())) errors.email = messages.email;
  if (mode === 'register') {
    if (values.password.length < 8 || values.password.length > 72) {
      errors.password = messages.passwordLength;
    }
  } else if (!values.password) {
    errors.password = messages.passwordMissing;
  }
  return errors;
}

/** Turns an API error into Polish messages under the fields. */
function errorsFromApi(mode: Mode, error: unknown): Errors {
  if (!(error instanceof ApiError)) return { form: messages.offline };
  if (mode === 'login' && error.status === 401) return { password: messages.wrongCredentials };
  if (mode === 'register' && error.status === 409) return { email: messages.emailTaken };
  if (mode === 'login' && error.status === 429) return { form: messages.tooManyAttempts };
  if (error.status === 400 && error.body?.details?.length) {
    const errors: Errors = {};
    for (const { field } of error.body.details) {
      if (field === 'displayName') errors.displayName = messages.displayName;
      else if (field === 'email') errors.email = messages.email;
      else if (field === 'password') {
        errors.password = mode === 'register' ? messages.passwordLength : messages.wrongCredentials;
      } else errors.form = messages.unknown;
    }
    return errors;
  }
  return { form: messages.unknown };
}

interface LoginPageProps {
  onLoggedIn: (user: User) => void;
  /** A success message shown as a toast, for example after an account delete (spec 001/R13). */
  notice?: string;
  /** Called once the notice is shown, so the parent can drop it and a later visit does not show it again. */
  onNoticeShown?: () => void;
}

/** Artboard "1. Logowanie": tabs Logowanie and Rejestracja (spec 001). */
export function LoginPage({ onLoggedIn, notice, onNoticeShown }: LoginPageProps) {
  const toast = useToast(notice);
  // The toast keeps its own copy of the notice, so the parent can drop it now (spec 001/R13).
  useEffect(() => {
    if (notice) onNoticeShown?.();
  }, [notice, onNoticeShown]);
  const [mode, setMode] = useState<Mode>('login');
  const [values, setValues] = useState<Values>({ displayName: '', email: '', password: '' });
  const [errors, setErrors] = useState<Errors>({});
  const [sending, setSending] = useState(false);

  function switchTo(next: Mode): void {
    setMode(next);
    setErrors({});
  }

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const found = validate(mode, values);
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setSending(true);
    try {
      const email = values.email.trim();
      const user =
        mode === 'login'
          ? await api.login({ email, password: values.password })
          : await api.register({
              displayName: values.displayName.trim(),
              email,
              password: values.password,
            });
      onLoggedIn(user);
    } catch (error) {
      setErrors(errorsFromApi(mode, error));
      setSending(false);
    }
  }

  const change = (field: Field) => (value: string) => setValues({ ...values, [field]: value });

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-8 text-slate-900">
      <div className="w-full max-w-sm">
        <h1 className="text-center text-3xl font-bold">ProductLab</h1>
        <p className="mt-2 text-center text-sm text-slate-600">
          Ćwicz rozmowy rekrutacyjne z agentem AI.
        </p>

        <div className="mt-6 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <div role="tablist" className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1">
            <Tab label="Logowanie" selected={mode === 'login'} onSelect={() => switchTo('login')} />
            <Tab
              label="Rejestracja"
              selected={mode === 'register'}
              onSelect={() => switchTo('register')}
            />
          </div>

          <form
            role="tabpanel"
            aria-label={mode === 'login' ? 'Logowanie' : 'Rejestracja'}
            noValidate
            onSubmit={(event) => void submit(event)}
            className="mt-6 flex flex-col gap-4"
          >
            {mode === 'register' && (
              <TextField
                label="Imię i nazwisko"
                autoComplete="name"
                value={values.displayName}
                error={errors.displayName}
                onChange={change('displayName')}
              />
            )}
            <TextField
              label="E-mail"
              type="email"
              autoComplete="email"
              value={values.email}
              error={errors.email}
              onChange={change('email')}
            />
            <TextField
              label="Hasło"
              type="password"
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              value={values.password}
              error={errors.password}
              onChange={change('password')}
            />
            {errors.form && (
              <p role="alert" className="text-sm text-red-600">
                {errors.form}
              </p>
            )}
            <button
              type="submit"
              disabled={sending}
              className="rounded-md bg-indigo-600 px-4 py-2 font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
            >
              {mode === 'login' ? 'Zaloguj się' : 'Załóż konto'}
            </button>
          </form>
        </div>
      </div>
      <ToastRegion toast={toast.toast} onClose={toast.hide} />
    </main>
  );
}

function Tab({ label, selected, onSelect }: { label: string; selected: boolean; onSelect: () => void }) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={selected}
      onClick={onSelect}
      className={`rounded-md px-3 py-1.5 text-sm font-medium ${
        selected ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
      }`}
    >
      {label}
    </button>
  );
}

interface TextFieldProps {
  label: string;
  value: string;
  error: string | undefined;
  onChange: (value: string) => void;
  type?: 'text' | 'email' | 'password';
  autoComplete: string;
}

function TextField({ label, value, error, onChange, type = 'text', autoComplete }: TextFieldProps) {
  const id = useId();
  const errorId = `${id}-error`;
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <input
        id={id}
        type={type}
        autoComplete={autoComplete}
        value={value}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        onChange={(event) => onChange(event.target.value)}
        className={`rounded-md border px-3 py-2 outline-none focus:ring-2 focus:ring-indigo-500 ${
          error ? 'border-red-500' : 'border-slate-300'
        }`}
      />
      {error && (
        <p id={errorId} className="text-sm text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
