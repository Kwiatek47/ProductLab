import { useEffect, useState } from 'react';
import { api, type AdminTask, type ModesResponse, type Page } from '../api';
import { levelLabels } from '../labels';
import { TaskForm } from './TaskForm';

const PAGE_SIZE = 20;
/** How long the archive toast with "Cofnij" stays. */
const TOAST_MS = 10_000;

const messages = {
  empty: 'Brak zadań dla tych filtrów.',
  loadFailed: 'Nie udało się wczytać zadań. Odśwież stronę.',
  modesFailed: 'Nie udało się wczytać trybów. Odśwież stronę.',
  actionFailed: 'Nie udało się zmienić zadania. Spróbuj ponownie.',
};

/** null: closed. 'new': form for a new task. A task: form to edit it. */
type FormState = null | 'new' | AdminTask;

interface TaskCatalogProps {
  /** Called after a task is created, edited, archived or restored. */
  onChanged: () => void;
}

/**
 * Task catalog of artboard "4. Panel admina" (spec 002/US3): search, mode
 * filter, "Pokaż archiwalne", table, task form and the archive toast.
 */
export function TaskCatalog({ onChanged }: TaskCatalogProps) {
  const [modes, setModes] = useState<ModesResponse['modes']>([]);
  const [search, setSearch] = useState('');
  const [mode, setMode] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [list, setList] = useState<Page<AdminTask> | null>(null);
  const [error, setError] = useState('');
  const [modesError, setModesError] = useState(false);
  const [form, setForm] = useState<FormState>(null);
  const [archived, setArchived] = useState<AdminTask | null>(null);

  useEffect(() => {
    let active = true;
    api
      .modes()
      .then((response) => active && setModes(response.modes))
      .catch(() => active && setModesError(true));
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    api
      .adminTasks({ search: search.trim(), mode, archived: showArchived ? undefined : false, page, limit: PAGE_SIZE })
      .then((response) => {
        if (!active) return;
        const lastPage = Math.max(1, Math.ceil(response.total / response.limit));
        // An archive can empty the last page: show the new last page instead.
        if (response.items.length === 0 && page > lastPage) {
          setPage(lastPage);
          return;
        }
        setList(response);
        setError('');
      })
      .catch(() => active && setError(messages.loadFailed));
    return () => {
      active = false;
    };
  }, [search, mode, showArchived, page, reload]);

  useEffect(() => {
    if (!archived) return;
    const timer = setTimeout(() => setArchived(null), TOAST_MS);
    return () => clearTimeout(timer);
  }, [archived]);

  const changed = () => {
    setReload((value) => value + 1);
    onChanged();
  };

  const filter = (apply: () => void) => {
    apply();
    setPage(1);
  };

  const archive = (task: AdminTask) => {
    api
      .archiveTask(task.id)
      .then(() => {
        setArchived(task);
        changed();
      })
      .catch(() => setError(messages.actionFailed));
  };

  const restore = (task: AdminTask) => {
    setArchived(null);
    api
      .updateTask(task.id, { archived: false })
      .then(changed)
      .catch(() => setError(messages.actionFailed));
  };

  const pages = list ? Math.max(1, Math.ceil(list.total / list.limit)) : 1;

  return (
    <section className="mt-6 rounded-lg border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Katalog zadań</h2>
        <button
          type="button"
          onClick={() => setForm('new')}
          className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
        >
          Nowe zadanie
        </button>
      </div>

      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
        <label className="flex flex-1 flex-col gap-1 text-sm font-medium text-slate-700">
          Szukaj
          <input
            type="search"
            maxLength={120}
            value={search}
            onChange={(event) => filter(() => setSearch(event.target.value))}
            placeholder="Tytuł zadania"
            className="rounded-md border border-slate-300 px-3 py-2 font-normal"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium text-slate-700">
          Tryb
          <select
            value={mode}
            onChange={(event) => filter(() => setMode(event.target.value))}
            className="rounded-md border border-slate-300 px-3 py-2 font-normal"
          >
            <option value="">Wszystkie tryby</option>
            {modes.map((item) => (
              <option key={item.key} value={item.key}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 py-2 text-sm">
          <input
            type="checkbox"
            checked={showArchived}
            onChange={(event) => filter(() => setShowArchived(event.target.checked))}
          />
          Pokaż archiwalne
        </label>
      </div>

      {(error || modesError) && (
        <p role="alert" className="mt-4 text-sm text-red-700">
          {error || messages.modesFailed}
        </p>
      )}

      {list && list.items.length === 0 && <p className="mt-6 text-sm text-slate-600">{messages.empty}</p>}
      {/* `relative` keeps the absolute sr-only header inside the scroll box, so the page has no horizontal scroll. */}
      {list && list.items.length > 0 && (
        <div className="relative mt-4 overflow-x-auto">
          <table className="w-full min-w-[40rem] text-left text-sm">
            <thead className="border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-2 pr-3 font-medium">Zadanie</th>
                <th className="py-2 pr-3 font-medium">Poziom</th>
                <th className="py-2 pr-3 font-medium">Wymagania</th>
                <th className="py-2 pr-3 font-medium">Sesje</th>
                <th className="py-2 pr-3 font-medium">Średni wynik</th>
                <th className="py-2 font-medium">
                  <span className="sr-only">Akcje</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {list.items.map((task) => (
                <tr key={task.id} className="border-b border-slate-100 last:border-0">
                  <td className="py-2 pr-3">
                    <span className={task.archived ? 'text-slate-500' : 'font-medium'}>{`${task.number}. ${task.title}`}</span>
                    {task.archived && (
                      <span className="ml-2 rounded bg-slate-200 px-1.5 py-0.5 text-xs text-slate-700">Archiwalne</span>
                    )}
                  </td>
                  <td className="py-2 pr-3">{levelLabels[task.level]}</td>
                  <td className="py-2 pr-3">{task.plannedRequirements.length}</td>
                  <td className="py-2 pr-3">{task.sessionCount}</td>
                  <td className="py-2 pr-3">{task.averageScore ?? '–'}</td>
                  <td className="py-2 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => setForm(task)}
                      className="rounded-md px-2 py-1 font-medium text-indigo-700 hover:bg-indigo-50"
                    >
                      Edytuj
                    </button>
                    {task.archived ? (
                      <button
                        type="button"
                        onClick={() => restore(task)}
                        className="rounded-md px-2 py-1 font-medium text-indigo-700 hover:bg-indigo-50"
                      >
                        Przywróć
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => archive(task)}
                        className="rounded-md px-2 py-1 font-medium text-red-700 hover:bg-red-50"
                      >
                        Archiwizuj
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {list && pages > 1 && (
        <div className="mt-4 flex items-center justify-between text-sm">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage(page - 1)}
            className="rounded-md border border-slate-300 px-3 py-1.5 hover:bg-slate-100 disabled:opacity-40"
          >
            Poprzednia
          </button>
          <span>
            Strona {page} z {pages}
          </span>
          <button
            type="button"
            disabled={page >= pages}
            onClick={() => setPage(page + 1)}
            className="rounded-md border border-slate-300 px-3 py-1.5 hover:bg-slate-100 disabled:opacity-40"
          >
            Następna
          </button>
        </div>
      )}

      {archived && (
        <div
          role="status"
          className="fixed inset-x-4 bottom-4 z-20 mx-auto flex max-w-md items-center justify-between gap-3 rounded-lg bg-slate-900 px-4 py-3 text-sm text-white shadow-lg"
        >
          <span>Zarchiwizowano zadanie „{archived.title}”.</span>
          <button
            type="button"
            onClick={() => restore(archived)}
            className="rounded-md px-2 py-1 font-semibold text-indigo-200 hover:bg-slate-800"
          >
            Cofnij
          </button>
        </div>
      )}

      {form !== null && (
        <TaskForm
          task={form === 'new' ? null : form}
          modes={modes}
          onCancel={() => setForm(null)}
          onSaved={() => {
            setForm(null);
            changed();
          }}
        />
      )}
    </section>
  );
}
