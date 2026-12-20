import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { api, type ModesResponse, type User } from '../api';
import { ToastRegion } from '../components/Toast';
import { useToast } from '../components/use-toast';
import { ActiveSessionBanner } from '../home/ActiveSessionBanner';
import { HistoryTab } from '../home/HistoryTab';
import { ProgressTab } from '../home/ProgressTab';
import { QuickStartTab } from '../home/QuickStartTab';
import { TaskListTab } from '../home/TaskListTab';
import { initials } from '../initials';
import { ProfileDialog } from './ProfileDialog';

interface HomePageProps {
  user: User;
  onLogout: () => Promise<void>;
  /** The profile dialog saved a new display name or language. */
  onUserChange: (user: User) => void;
  /** The account is deleted; the app shows the login page. */
  onAccountDeleted: () => void;
}

/** Tabs of the home page. */
const TABS = [
  { key: 'tasks', label: 'Zadania' },
  { key: 'quick-start', label: 'Szybki start' },
  { key: 'history', label: 'Historia' },
  { key: 'progress', label: 'Postępy' },
] as const;
type TabKey = (typeof TABS)[number]['key'];

/**
 * Navigation state that opens a tab and shows a success toast, for example
 * `{ tab: 'history', notice: 'Usunięto sesję.' }` after a session delete (spec 008/R7).
 */
export interface HomeLocationState {
  tab?: TabKey;
  notice?: string;
}

const messages = {
  profileSaved: 'Zapisano profil.',
};

function initialTab(state: unknown): TabKey {
  const tab = (state as HomeLocationState | null)?.tab;
  return TABS.some(({ key }) => key === tab) && tab ? tab : 'tasks';
}

/**
 * Artboard "2. Strona główna": header with the profile dialog (spec 001),
 * active session banner and the tabs "Zadania" (spec 002),
 * "Szybki start" (spec 003), "Historia" and "Postępy" (spec 008).
 */
export function HomePage({ user, onLogout, onUserChange, onAccountDeleted }: HomePageProps) {
  const [profileOpen, setProfileOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const [tab, setTab] = useState<TabKey>(() => initialTab(location.state));
  const notice = (location.state as HomeLocationState | null)?.notice;
  const toast = useToast(notice);
  const [modes, setModes] = useState<ModesResponse | null>(null);
  const [modesFailed, setModesFailed] = useState(false);

  // The toast took the notice: drop it from the history entry, so a reload does not show it again.
  useEffect(() => {
    if (!notice) return;
    const state: HomeLocationState = { tab: (location.state as HomeLocationState).tab };
    void navigate(location.pathname, { replace: true, state });
  }, [notice, location.state, location.pathname, navigate]);

  useEffect(() => {
    let active = true;
    api
      .modes()
      .then((response) => active && setModes(response))
      .catch(() => active && setModesFailed(true));
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-3 sm:px-6">
        <span className="text-lg font-bold">ProductLab</span>
        <div className="flex items-center gap-3">
          {user.role === 'ADMIN' && (
            <Link
              to="/admin"
              className="whitespace-nowrap rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium hover:bg-slate-100"
            >
              Panel admina
            </Link>
          )}
          <button
            type="button"
            aria-label={`Profil: ${user.displayName}`}
            title={user.displayName}
            onClick={() => setProfileOpen(true)}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-sm font-semibold text-white hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2"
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
      <main className="mx-auto max-w-4xl p-4 sm:p-6">
        <h1 className="text-2xl font-bold">Witaj, {user.displayName}!</h1>
        <ActiveSessionBanner />

        <div role="tablist" aria-label="Strona główna" className="mt-6 flex gap-1 overflow-x-auto border-b border-slate-200">
          {TABS.map(({ key, label }) => (
            <button
              key={key}
              type="button"
              role="tab"
              id={`home-tab-${key}`}
              aria-selected={tab === key}
              aria-controls={`home-panel-${key}`}
              onClick={() => setTab(key)}
              className={`-mb-px flex-auto whitespace-nowrap border-b-2 px-2 py-2 text-sm font-medium sm:flex-none sm:px-4 ${
                tab === key ? 'border-indigo-600 text-indigo-700' : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {/* Every panel stays mounted, so a tab keeps its data and filters while another tab is open. */}
        {TABS.map(({ key }) => (
          <div
            key={key}
            role="tabpanel"
            id={`home-panel-${key}`}
            aria-labelledby={`home-tab-${key}`}
            hidden={tab !== key}
            className="rounded-b-lg border border-t-0 border-slate-200 bg-white p-4 shadow-sm sm:p-6"
          >
            {key === 'tasks' && <TaskListTab modes={modes} defaultLanguage={user.defaultLanguage} />}
            {key === 'quick-start' && (
              <QuickStartTab modes={modes} modesFailed={modesFailed} defaultLanguage={user.defaultLanguage} />
            )}
            {key === 'history' && <HistoryTab active={tab === 'history'} onQuickStart={() => setTab('quick-start')} />}
            {key === 'progress' && <ProgressTab />}
          </div>
        ))}
      </main>
      {profileOpen && (
        <ProfileDialog
          user={user}
          onClose={() => setProfileOpen(false)}
          onSaved={(saved) => {
            setProfileOpen(false);
            onUserChange(saved);
            toast.show(messages.profileSaved);
          }}
          onDeleted={onAccountDeleted}
        />
      )}
      <ToastRegion toast={toast.toast} onClose={toast.hide} />
    </div>
  );
}
