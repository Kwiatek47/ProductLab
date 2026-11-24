import type { User } from '../api';
import { initials } from '../initials';

interface HomePageProps {
  user: User;
  onLogout: () => Promise<void>;
}

/**
 * Placeholder of artboard "2. Strona główna": only the header for now.
 * The task list and quick start come in T09.
 */
export function HomePage({ user, onLogout }: HomePageProps) {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3 sm:px-6">
        <span className="text-lg font-bold">ProductLab</span>
        <div className="flex items-center gap-3">
          <span
            title={user.displayName}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-indigo-600 text-sm font-semibold text-white"
          >
            {initials(user.displayName)}
          </span>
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
        <p className="mt-2 text-slate-600">Tu pojawi się lista zadań i szybki start.</p>
      </main>
    </div>
  );
}
