import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { api, ApiError, type Page, type SessionListItem, type SessionStatus } from '../api';
import { dateTime, levelLabels, modeLabels, sessionLabel, sessionStatusLabels } from '../labels';

interface HistoryTabProps {
  /** The tab is open. A hidden tab does not poll; opening it loads the page again. */
  active: boolean;
  /** Opens the "Szybki start" tab, for the empty history. */
  onQuickStart: () => void;
}

/** While an item is EVALUATING, the page is fetched again this often (spec 008, "User interface"). */
export const HISTORY_REFRESH_MS = 10_000;

const FILTER_STATUSES: SessionStatus[] = ['COMPLETED', 'EVALUATING', 'EVALUATION_FAILED', 'ABANDONED', 'IN_PROGRESS', 'CREATED'];

const labelStyles: Record<SessionStatus, string> = {
  CREATED: 'bg-slate-100 text-slate-700',
  IN_PROGRESS: 'bg-sky-100 text-sky-800',
  EVALUATING: 'bg-indigo-50 text-indigo-700',
  COMPLETED: 'bg-emerald-100 text-emerald-800',
  EVALUATION_FAILED: 'bg-red-100 text-red-800',
  ABANDONED: 'bg-amber-100 text-amber-800',
};

/**
 * Tab "Historia" of artboard "2. Strona główna" (spec 008, "User
 * interface"): status filter, own sessions newest first, page by page. An
 * item opens the session screen, which shows the result or the state.
 */
export function HistoryTab({ active, onQuickStart }: HistoryTabProps) {
  const [status, setStatus] = useState<SessionStatus | ''>('');
  const [pageNumber, setPageNumber] = useState(1);
  const [loaded, setLoaded] = useState<Page<SessionListItem> | null>(null);
  const [failed, setFailed] = useState(false);
  /** Grows to fetch the same page again. */
  const [refresh, setRefresh] = useState(0);
  /** Grows when a fetch ends, with or without success: the polling timer starts again after each one. */
  const [settled, setSettled] = useState(0);
  /** Sessions whose "Ponów" request runs: their buttons are blocked, so a double click sends one retry. */
  const [retrying, setRetrying] = useState<ReadonlySet<string>>(new Set());
  const [retryFailed, setRetryFailed] = useState(false);

  useEffect(() => {
    let current = true;
    api
      .sessionHistory(pageNumber, status || undefined)
      .then((page) => {
        if (!current) return;
        // The total fell, for example after a delete in another tab: show the last page that has items.
        if (page.items.length === 0 && pageNumber > 1) {
          setPageNumber(Math.max(1, Math.ceil(page.total / page.limit)));
          return;
        }
        setLoaded(page);
        setFailed(false);
      })
      .catch(() => current && setFailed(true))
      .finally(() => current && setSettled((value) => value + 1));
    return () => {
      current = false;
    };
  }, [pageNumber, status, refresh]);

  // Opening the tab shows fresh data; the first load happens when the page loads.
  const wasActive = useRef(active);
  useEffect(() => {
    if (active && !wasActive.current) setRefresh((value) => value + 1);
    wasActive.current = active;
  }, [active]);

  const evaluating = loaded?.items.some((item) => item.status === 'EVALUATING') ?? false;
  useEffect(() => {
    if (!active || !evaluating) return;
    const timer = setTimeout(() => setRefresh((value) => value + 1), HISTORY_REFRESH_MS);
    return () => clearTimeout(timer);
  }, [active, evaluating, settled]);

  const pages = loaded ? Math.max(1, Math.ceil(loaded.total / loaded.limit)) : 1;

  /**
   * "Ponów" (spec 008, "User interface", spec 007/R8). After 202 the item
   * shows "Oceniamy" at once, and the page loads again: a new fetch drops an
   * older one still in flight, and the status filter applies. A 409 means
   * that a retry in another tab already changed the status: the page loads
   * again without an error.
   */
  const retryEvaluation = (sessionId: string) => {
    setRetrying((current) => new Set(current).add(sessionId));
    setRetryFailed(false);
    api
      .retryEvaluation(sessionId)
      .then(() => {
        setLoaded(
          (current) =>
            current && {
              ...current,
              items: current.items.map((entry) => (entry.id === sessionId ? { ...entry, status: 'EVALUATING' } : entry)),
            },
        );
        setRefresh((value) => value + 1);
      })
      .catch((error: unknown) => {
        if (error instanceof ApiError && error.status === 409) setRefresh((value) => value + 1);
        else setRetryFailed(true);
      })
      .finally(() =>
        setRetrying((current) => {
          const next = new Set(current);
          next.delete(sessionId);
          return next;
        }),
      );
  };

  return (
    <div className="space-y-4">
      <div className="max-w-xs">
        <label htmlFor="history-status" className="block text-sm font-medium text-slate-700">
          Status sesji
        </label>
        <select
          id="history-status"
          value={status}
          onChange={(event) => {
            setStatus(event.target.value as SessionStatus | '');
            setPageNumber(1);
          }}
          className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm"
        >
          <option value="">Wszystkie</option>
          {FILTER_STATUSES.map((value) => (
            <option key={value} value={value}>
              {sessionStatusLabels[value]}
            </option>
          ))}
        </select>
      </div>

      {failed && (
        <p role="alert" className="text-sm text-red-700">
          {loaded ? 'Nie udało się odświeżyć historii.' : 'Nie udało się wczytać historii. Odśwież stronę.'}
        </p>
      )}
      {!failed && !loaded && <p className="text-sm text-slate-500">Ładowanie historii…</p>}
      {retryFailed && (
        <p role="alert" className="text-sm text-red-700">
          Nie udało się ponowić oceny.
        </p>
      )}

      {loaded && loaded.items.length === 0 && (
        status ? (
          <p className="text-sm text-slate-600">Brak sesji o tym statusie.</p>
        ) : (
          <div className="text-sm text-slate-600">
            <p>Nie masz jeszcze żadnej sesji.</p>
            <button
              type="button"
              onClick={onQuickStart}
              className="mt-3 rounded-md bg-indigo-600 px-4 py-2 font-medium text-white hover:bg-indigo-700"
            >
              Szybki start
            </button>
          </div>
        )
      )}

      {loaded && loaded.items.length > 0 && (
        <ul aria-label="Historia sesji" className="divide-y divide-slate-100 rounded-md border border-slate-200">
          {loaded.items.map((item) => (
            <li key={item.id} className="flex flex-col sm:flex-row sm:items-center">
              <Link
                to={`/sessions/${item.id}`}
                className="flex min-w-0 flex-1 items-center justify-between gap-3 px-3 py-3 hover:bg-slate-50 sm:px-4"
              >
                <span className="min-w-0">
                  <span className="block truncate font-medium text-slate-900">
                    {item.task.number}. {item.task.title}
                  </span>
                  <span className="block text-sm text-slate-600">
                    {modeLabels[item.mode] ?? item.mode} · {levelLabels[item.level]} · {dateTime(item.createdAt)}
                  </span>
                </span>
                <span
                  data-testid="session-label"
                  className={`shrink-0 whitespace-nowrap rounded-full px-3 py-0.5 text-sm font-semibold ${labelStyles[item.status]}`}
                >
                  {sessionLabel(item.status, item.overallScore)}
                </span>
              </Link>
              {item.status === 'EVALUATION_FAILED' && (
                <button
                  type="button"
                  onClick={() => retryEvaluation(item.id)}
                  disabled={retrying.has(item.id)}
                  aria-label={`Ponów ocenę sesji ${item.task.number}. ${item.task.title}`}
                  className="mx-3 mb-3 shrink-0 self-end rounded-md border border-slate-300 px-3 py-1 text-sm font-medium text-slate-800 hover:bg-slate-100 disabled:opacity-50 sm:mb-0 sm:ml-0 sm:mr-4 sm:self-auto"
                >
                  Ponów
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {loaded && pages > 1 && (
        <nav aria-label="Strony historii" className="flex items-center justify-between gap-3 text-sm">
          <button
            type="button"
            disabled={pageNumber <= 1}
            onClick={() => setPageNumber((value) => value - 1)}
            className="rounded-md border border-slate-300 px-3 py-1.5 font-medium hover:bg-slate-100 disabled:opacity-50"
          >
            Nowsze
          </button>
          <span className="text-slate-600">
            Strona {pageNumber} z {pages}
          </span>
          <button
            type="button"
            disabled={pageNumber >= pages}
            onClick={() => setPageNumber((value) => value + 1)}
            className="rounded-md border border-slate-300 px-3 py-1.5 font-medium hover:bg-slate-100 disabled:opacity-50"
          >
            Starsze
          </button>
        </nav>
      )}
    </div>
  );
}
