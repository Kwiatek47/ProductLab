import { useEffect, useState } from 'react';
import { api, type AdminUser, type Page, type Role } from '../api';
import type { ToastControls } from '../components/use-toast';
import { initials } from '../initials';

const PAGE_SIZE = 20;
const ROLES: Role[] = ['USER', 'ADMIN'];

const messages = {
  loadFailed: 'Nie udało się wczytać użytkowników. Odśwież stronę.',
  changeFailed: 'Nie udało się zmienić roli. Odśwież stronę i spróbuj ponownie.',
  ownRole: 'Nie możesz zmienić własnej roli.',
  changed: (user: AdminUser) => `Zmieniono rolę użytkownika ${user.displayName} na ${user.role}.`,
};

interface UsersSectionProps {
  /** The logged-in admin. Their own role switch is disabled (spec 002/R8). */
  currentUserId: string;
  /** Called with the number of all users after each load. */
  onTotal: (total: number) => void;
  /** Shows the one toast of the admin panel. */
  showToast: ToastControls['show'];
}

/**
 * Users section of artboard "4. Panel admina" (spec 002/US4): initials,
 * name, email, number of sessions and a USER or ADMIN role switch.
 * A role change shows a toast (spec 002/R12).
 */
export function UsersSection({ currentUserId, onTotal, showToast }: UsersSectionProps) {
  const [page, setPage] = useState(1);
  const [list, setList] = useState<Page<AdminUser> | null>(null);
  const [error, setError] = useState('');
  const [pendingId, setPendingId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    api
      .adminUsers(page, PAGE_SIZE)
      .then((response) => {
        if (!active) return;
        setList(response);
        setError('');
        onTotal(response.total);
      })
      .catch(() => active && setError(messages.loadFailed));
    return () => {
      active = false;
    };
  }, [page, onTotal]);

  const changeRole = (user: AdminUser, role: Role) => {
    if (user.role === role || pendingId) return;
    setPendingId(user.id);
    api
      .changeRole(user.id, role)
      .then((changed) => {
        setList((current) =>
          current && { ...current, items: current.items.map((item) => (item.id === changed.id ? changed : item)) },
        );
        setError('');
        showToast(messages.changed(changed));
      })
      .catch(() => setError(messages.changeFailed))
      .finally(() => setPendingId(null));
  };

  const pages = list ? Math.max(1, Math.ceil(list.total / list.limit)) : 1;
  // The label and the buttons follow the loaded page: after a failed load the shown users keep their page number.
  const shownPage = list?.page ?? page;

  return (
    <section className="mt-6 rounded-lg border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
      <h2 className="text-lg font-semibold">Użytkownicy</h2>

      {error && (
        <p role="alert" className="mt-4 text-sm text-red-700">
          {error}
        </p>
      )}

      {list && (
        <ul aria-label="Użytkownicy" className="mt-4 divide-y divide-slate-100">
          {list.items.map((user) => {
            const own = user.id === currentUserId;
            return (
              <li key={user.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:gap-3">
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <span
                    aria-hidden="true"
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-200 text-sm font-semibold text-slate-700"
                  >
                    {initials(user.displayName)}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate font-medium">{user.displayName}</p>
                    <p className="truncate text-sm text-slate-600">{user.email}</p>
                  </div>
                </div>
                {/* On phones the count and the switch go under the name, so the name and email keep the full width. */}
                <div className="flex items-start justify-between gap-3 pl-12 sm:items-center sm:pl-0">
                  <span className="py-1.5 text-sm whitespace-nowrap text-slate-600">Sesje: {user.sessionCount}</span>
                  <div className="flex flex-col items-end gap-1">
                    <div
                      role="group"
                      aria-label={`Rola: ${user.displayName}`}
                      className="inline-flex overflow-hidden rounded-md border border-slate-300 text-xs font-semibold"
                    >
                      {ROLES.map((role) => (
                        <button
                          key={role}
                          type="button"
                          aria-pressed={user.role === role}
                          disabled={own || pendingId !== null}
                          onClick={() => changeRole(user, role)}
                          className={`px-3 py-1.5 disabled:cursor-not-allowed ${
                            user.role === role ? 'bg-indigo-600 text-white' : 'bg-white text-slate-700 hover:bg-slate-100'
                          } ${own ? 'opacity-60' : ''}`}
                        >
                          {role}
                        </button>
                      ))}
                    </div>
                    {own && <p className="text-xs text-slate-500">{messages.ownRole}</p>}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {list && pages > 1 && (
        <div className="mt-4 flex items-center justify-between text-sm">
          <button
            type="button"
            disabled={shownPage <= 1}
            onClick={() => setPage(shownPage - 1)}
            className="rounded-md border border-slate-300 px-3 py-1.5 hover:bg-slate-100 disabled:opacity-40"
          >
            Poprzednia
          </button>
          <span>
            Strona {shownPage} z {pages}
          </span>
          <button
            type="button"
            disabled={shownPage >= pages}
            onClick={() => setPage(shownPage + 1)}
            className="rounded-md border border-slate-300 px-3 py-1.5 hover:bg-slate-100 disabled:opacity-40"
          >
            Następna
          </button>
        </div>
      )}
    </section>
  );
}
