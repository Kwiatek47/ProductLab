import { useEffect, useMemo, useState } from 'react';
import {
  allAvailableTasks,
  type AvailableTask,
  type Language,
  type Level,
  type ModesResponse,
  type OwnTaskStatus,
} from '../api';
import { levelLabels, modeLabels, ownTaskStatusLabels } from '../labels';
import { TaskDialog } from './TaskDialog';

interface TaskListTabProps {
  modes: ModesResponse | null;
  /** The user's default conversation language, for the task dialog (spec 003/R6). */
  defaultLanguage: Language;
}

const LEVELS: Level[] = ['JUNIOR', 'MID', 'SENIOR'];
const STATUSES: OwnTaskStatus[] = ['NEW', 'TRIED', 'SOLVED'];

const statusStyles: Record<OwnTaskStatus, string> = {
  NEW: 'bg-slate-100 text-slate-700',
  TRIED: 'bg-amber-100 text-amber-800',
  SOLVED: 'bg-emerald-100 text-emerald-800',
};

const selectClass = 'mt-1 w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm';

/**
 * Tab "Zadania" of artboard "2. Strona główna" (spec 002, "User interface"):
 * counter, search, filters, task table and "Losuj z listy". A task opens the
 * task dialog (spec 003). The list is small, so it is loaded once and
 * filtered in the browser.
 */
export function TaskListTab({ modes, defaultLanguage }: TaskListTabProps) {
  const [tasks, setTasks] = useState<AvailableTask[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [search, setSearch] = useState('');
  const [mode, setMode] = useState('');
  const [level, setLevel] = useState<Level | ''>('');
  const [status, setStatus] = useState<OwnTaskStatus | ''>('');
  const [opened, setOpened] = useState<AvailableTask | null>(null);

  useEffect(() => {
    let active = true;
    allAvailableTasks()
      .then((loaded) => active && setTasks(loaded))
      .catch(() => active && setLoadFailed(true));
    return () => {
      active = false;
    };
  }, []);

  const visible = useMemo(() => {
    const query = search.trim().toLocaleLowerCase('pl');
    return (tasks ?? []).filter(
      (task) =>
        (!mode || task.modes.includes(mode)) &&
        (!level || task.level === level) &&
        (!status || task.status === status) &&
        (!query || `${task.title} ${task.text}`.toLocaleLowerCase('pl').includes(query)),
    );
  }, [tasks, search, mode, level, status]);

  if (loadFailed) {
    return (
      <p role="alert" className="text-sm text-red-700">
        Nie udało się wczytać zadań. Odśwież stronę.
      </p>
    );
  }
  if (!tasks) return <p className="text-sm text-slate-500">Ładowanie zadań…</p>;

  const solved = tasks.filter((task) => task.status === 'SOLVED').length;
  const drawFromList = () => {
    const index = Math.min(Math.floor(Math.random() * visible.length), visible.length - 1);
    setOpened(visible[index] ?? null);
  };

  return (
    <section>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm font-medium text-slate-700">
          Rozwiązane {solved} z {tasks.length}
        </p>
        <button
          type="button"
          onClick={drawFromList}
          disabled={visible.length === 0}
          className="rounded-md border border-indigo-600 px-3 py-1.5 text-sm font-medium text-indigo-700 hover:bg-indigo-50 disabled:opacity-50"
        >
          Losuj z listy
        </button>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-4">
        <label className="block text-sm font-medium text-slate-700 sm:col-span-4">
          Szukaj zadania
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Tytuł lub treść"
            className={selectClass}
          />
        </label>
        <label className="block text-sm font-medium text-slate-700">
          Tryb
          <select value={mode} onChange={(event) => setMode(event.target.value)} className={selectClass}>
            <option value="">Wszystkie tryby</option>
            {modes?.modes.map((option) => (
              <option key={option.key} value={option.key}>
                {option.name}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-medium text-slate-700">
          Poziom
          <select value={level} onChange={(event) => setLevel(event.target.value as Level | '')} className={selectClass}>
            <option value="">Wszystkie poziomy</option>
            {LEVELS.map((option) => (
              <option key={option} value={option}>
                {levelLabels[option]}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-medium text-slate-700">
          Status
          <select
            value={status}
            onChange={(event) => setStatus(event.target.value as OwnTaskStatus | '')}
            className={selectClass}
          >
            <option value="">Wszystkie statusy</option>
            {STATUSES.map((option) => (
              <option key={option} value={option}>
                {ownTaskStatusLabels[option]}
              </option>
            ))}
          </select>
        </label>
      </div>

      {visible.length === 0 ? (
        <p className="mt-6 text-sm text-slate-600">Brak zadań dla tych filtrów.</p>
      ) : (
        <table className="mt-4 w-full table-fixed border-collapse text-left text-sm">
          <thead className="text-xs uppercase text-slate-500">
            <tr>
              <th className="w-28 py-2 pr-2 font-medium">Status</th>
              <th className="py-2 pr-2 font-medium">Zadanie</th>
              <th className="hidden py-2 pr-2 font-medium sm:table-cell">Tryby</th>
              <th className="hidden w-20 py-2 pr-2 font-medium sm:table-cell">Poziom</th>
              <th className="w-20 py-2 text-right font-medium">Najlepszy</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((task) => (
              <tr key={task.id} className="border-t border-slate-200">
                <td className="py-2 pr-2">
                  <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${statusStyles[task.status]}`}>
                    {ownTaskStatusLabels[task.status]}
                  </span>
                </td>
                <td className="py-2 pr-2">
                  <button
                    type="button"
                    onClick={() => setOpened(task)}
                    className="text-left font-medium text-indigo-700 hover:underline"
                  >
                    {task.number}. {task.title}
                  </button>
                </td>
                <td className="hidden py-2 pr-2 text-slate-600 sm:table-cell">
                  {task.modes.map((key) => modeLabels[key] ?? key).join(', ')}
                </td>
                <td className="hidden py-2 pr-2 text-slate-600 sm:table-cell">{levelLabels[task.level]}</td>
                <td className="py-2 text-right text-slate-700">
                  {task.bestScore === null ? '—' : `${task.bestScore}/100`}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {opened && (
        <TaskDialog task={opened} modes={modes} defaultLanguage={defaultLanguage} onClose={() => setOpened(null)} />
      )}
    </section>
  );
}
