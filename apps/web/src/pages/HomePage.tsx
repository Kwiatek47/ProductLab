import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { api, ApiError, type Level, type ModesResponse, type User } from '../api';
import { initials } from '../initials';
import { levelLabels, minutes } from '../labels';
import { ProfileDialog } from './ProfileDialog';

interface HomePageProps {
  user: User;
  onLogout: () => Promise<void>;
  /** The profile dialog saved a new display name or language. */
  onUserChange: (user: User) => void;
  /** The account is deleted; the app shows the login page. */
  onAccountDeleted: () => void;
}

/** Iteration 1 has only System Design (product.md, "Delivery plan"). */
const MODE = 'SYSTEM_DESIGN';
const LEVELS: Level[] = ['JUNIOR', 'MID', 'SENIOR'];

const messages = {
  noTask: 'Brak zadań dla tego trybu i poziomu.',
  modesFailed: 'Nie udało się wczytać trybów. Odśwież stronę.',
  unknown: 'Coś poszło nie tak. Spróbuj ponownie.',
};

/**
 * Placeholder of artboard "2. Strona główna" with a minimal quick start
 * (System Design, level choice). T09 adds the task list, the full quick
 * start, the task dialog and the active session banner.
 */
export function HomePage({ user, onLogout, onUserChange, onAccountDeleted }: HomePageProps) {
  const [profileOpen, setProfileOpen] = useState(false);
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3 sm:px-6">
        <span className="text-lg font-bold">ProductLab</span>
        <div className="flex items-center gap-3">
          <button
            type="button"
            aria-label={`Profil: ${user.displayName}`}
            title={user.displayName}
            onClick={() => setProfileOpen(true)}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-indigo-600 text-sm font-semibold text-white hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2"
          >
            {initials(user.displayName)}
          </button>
          <button
            type="button"
            onClick={() => void onLogout()}
            className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium hover:bg-slate-100"
          >
            Wyloguj
          </button>
        </div>
      </header>
      <main className="mx-auto max-w-3xl p-4 sm:p-6">
        <h1 className="text-2xl font-bold">Witaj, {user.displayName}!</h1>
        <QuickStart />
      </main>
      {profileOpen && (
        <ProfileDialog
          user={user}
          onClose={() => setProfileOpen(false)}
          onSaved={(saved) => {
            setProfileOpen(false);
            onUserChange(saved);
          }}
          onDeleted={onAccountDeleted}
        />
      )}
    </div>
  );
}

/** Tab "Szybki start" of spec 003, reduced to mode and level for iteration 1. */
function QuickStart() {
  const navigate = useNavigate();
  const [modes, setModes] = useState<ModesResponse | null>(null);
  const [level, setLevel] = useState<Level>('MID');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    api
      .modes()
      .then((response) => active && setModes(response))
      .catch(() => active && setError(messages.modesFailed));
    return () => {
      active = false;
    };
  }, []);

  const mode = modes?.modes.find((candidate) => candidate.key === MODE);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    api
      .createSession({ mode: MODE, level })
      .then((session) => navigate(`/sessions/${session.id}`))
      .catch((reason: unknown) => {
        setBusy(false);
        if (reason instanceof ApiError && reason.status === 409 && reason.body?.activeSessionId) {
          void navigate(`/sessions/${reason.body.activeSessionId}`);
        } else if (reason instanceof ApiError && reason.status === 404) {
          setError(messages.noTask);
        } else {
          setError(messages.unknown);
        }
      });
  };

  return (
    <form onSubmit={submit} className="mt-6 rounded-lg border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <h2 className="text-lg font-semibold">Szybki start</h2>

      <fieldset className="mt-4">
        <legend className="text-sm font-semibold text-slate-700">1. Tryb</legend>
        {mode ? (
          <div className="mt-2 rounded-md border-2 border-indigo-600 bg-indigo-50 p-3">
            <p className="font-medium">{mode.name}</p>
            <p className="text-sm text-slate-600">
              {mode.phases.map((phase) => `${phase.name} · ${minutes(phase.timeLimitSeconds)}`).join(', ')}
            </p>
          </div>
        ) : (
          <p className="mt-2 text-sm text-slate-500">Ładowanie…</p>
        )}
      </fieldset>

      <fieldset className="mt-4">
        <legend className="text-sm font-semibold text-slate-700">2. Poziom</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {LEVELS.map((value) => (
            <label
              key={value}
              className={`cursor-pointer rounded-md border px-4 py-2 text-sm font-medium focus-within:ring-2 focus-within:ring-indigo-500 ${
                level === value ? 'border-indigo-600 bg-indigo-50 text-indigo-800' : 'border-slate-300 hover:bg-slate-50'
              }`}
            >
              <input
                type="radio"
                name="level"
                value={value}
                checked={level === value}
                onChange={() => setLevel(value)}
                className="sr-only"
              />
              {levelLabels[value]}
            </label>
          ))}
        </div>
      </fieldset>

      {mode && (
        <p className="mt-4 text-sm text-slate-600">
          {mode.name} · {levelLabels[level]} · {minutes(mode.totalSeconds)}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-3 text-sm text-red-700">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={busy || !mode}
        className="mt-4 w-full rounded-md bg-indigo-600 px-4 py-2 font-medium text-white hover:bg-indigo-700 disabled:opacity-50 sm:w-auto"
      >
        Wylosuj i zacznij
      </button>
    </form>
  );
}
