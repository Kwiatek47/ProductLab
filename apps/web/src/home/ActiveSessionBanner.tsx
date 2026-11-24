import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { api, type SessionListItem } from '../api';

/**
 * Banner with "Wróć do sesji" when the user has a CREATED or IN_PROGRESS
 * session (spec 003/R5, "User interface"). Shows nothing when the request fails.
 */
export function ActiveSessionBanner() {
  const [session, setSession] = useState<SessionListItem | null>(null);

  useEffect(() => {
    let active = true;
    api
      .activeSessions()
      .then((response) => active && setSession(response.items[0] ?? null))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  if (!session) return null;
  return (
    <div
      role="status"
      className="mt-4 flex flex-col gap-3 rounded-lg border border-indigo-200 bg-indigo-50 p-4 sm:flex-row sm:items-center sm:justify-between"
    >
      <p className="text-sm text-indigo-900">
        Masz aktywną sesję: <span className="font-semibold">{session.task.title}</span>
      </p>
      <Link
        to={`/sessions/${session.id}`}
        className="rounded-md bg-indigo-600 px-4 py-2 text-center text-sm font-medium text-white hover:bg-indigo-700"
      >
        Wróć do sesji
      </Link>
    </div>
  );
}
