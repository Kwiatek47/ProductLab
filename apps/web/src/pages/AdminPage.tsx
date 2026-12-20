import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { api, type User } from '../api';
import { TaskCatalog } from '../admin/TaskCatalog';
import { UsersSection } from '../admin/UsersSection';
import { ToastRegion } from '../components/Toast';
import { useToast } from '../components/use-toast';
import { initials } from '../initials';

interface AdminPageProps {
  user: User;
}

/**
 * Artboard "4. Panel admina" (spec 002/US3, US4): counts of active tasks
 * and users, the task catalog and the users section with role changes.
 * The route is open only to admins (App.tsx). Both sections share one toast,
 * so a new message replaces the old one instead of covering it.
 */
export function AdminPage({ user }: AdminPageProps) {
  const [activeCount, setActiveCount] = useState<number | null>(null);
  const [countVersion, setCountVersion] = useState(0);
  const [userCount, setUserCount] = useState<number | null>(null);
  const showUserCount = useCallback((total: number) => setUserCount(total), []);
  const toast = useToast();

  useEffect(() => {
    let active = true;
    api
      .adminTasks({ archived: false, limit: 1 })
      .then((page) => active && setActiveCount(page.total))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [countVersion]);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3 sm:px-6">
        <div className="flex items-center gap-3">
          <Link to="/" className="text-lg font-bold">
            ProductLab
          </Link>
          <span className="rounded bg-indigo-100 px-2 py-0.5 text-xs font-semibold text-indigo-800">Admin</span>
        </div>
        <div className="flex items-center gap-3">
          <Link
            to="/"
            className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium hover:bg-slate-100"
          >
            Strona główna
          </Link>
          <span
            title={user.displayName}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-indigo-600 text-sm font-semibold text-white"
          >
            {initials(user.displayName)}
          </span>
        </div>
      </header>
      <main className="mx-auto max-w-5xl p-4 sm:p-6">
        <h1 className="text-2xl font-bold">Panel admina</h1>
        <div className="mt-4 flex flex-wrap gap-3">
          <p className="rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm font-medium shadow-sm">
            Aktywne zadania: {activeCount ?? '…'}
          </p>
          <p className="rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm font-medium shadow-sm">
            Użytkownicy: {userCount ?? '…'}
          </p>
        </div>
        <TaskCatalog onChanged={() => setCountVersion((value) => value + 1)} toast={toast} />
        <UsersSection currentUserId={user.id} onTotal={showUserCount} showToast={toast.show} />
      </main>
      <ToastRegion toast={toast.toast} onClose={toast.hide} />
    </div>
  );
}
