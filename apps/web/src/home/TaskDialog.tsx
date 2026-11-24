import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { AvailableTask, Language, ModesResponse } from '../api';
import { levelLabels, minutes, ownTaskStatusLabels } from '../labels';
import { ModeChoice } from './ModeChoice';
import { SessionOptions } from './SessionOptions';
import { useSessionOptions } from './use-session-options';
import { useStartSession } from './use-start-session';

interface TaskDialogProps {
  task: AvailableTask;
  modes: ModesResponse | null;
  /** The user's default conversation language (spec 003/R6). */
  defaultLanguage: Language;
  onClose: () => void;
}

/**
 * Task dialog of artboard "2. Strona główna" (spec 003, "User interface"):
 * the task, its level and own status, the choice of one of its modes, the
 * language, the live notes switch, "Anuluj" and "Rozpocznij sesję".
 */
export function TaskDialog({ task, modes, defaultLanguage, onClose }: TaskDialogProps) {
  const taskModes = (modes?.modes ?? []).filter((mode) => task.modes.includes(mode.key));
  const [mode, setMode] = useState('');
  const options = useSessionOptions(defaultLanguage);
  const { start, busy, error } = useStartSession();
  const dialog = useRef<HTMLDivElement>(null);
  // Until the user picks a mode, the first mode of the task that the app knows is chosen.
  const chosen = taskModes.find((candidate) => candidate.key === mode) ?? taskModes[0];

  useEffect(() => {
    dialog.current?.focus();
  }, []);

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [onClose]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (chosen) {
      start({
        mode: chosen.key,
        level: task.level,
        taskId: task.id,
        language: options.language,
        liveNotes: options.liveNotes,
      });
    }
  };

  return (
    <div className="fixed inset-0 z-10 flex items-end justify-center bg-slate-900/40 p-0 sm:items-center sm:p-4">
      <div
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="task-dialog-title"
        tabIndex={-1}
        className="max-h-full w-full max-w-lg overflow-y-auto rounded-t-lg bg-white p-5 shadow-xl outline-none sm:rounded-lg sm:p-6"
      >
        <form onSubmit={submit}>
          <h2 id="task-dialog-title" className="text-lg font-semibold">
            {task.number}. {task.title}
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            {levelLabels[task.level]} · {ownTaskStatusLabels[task.status]}
          </p>
          <p className="mt-4 whitespace-pre-line text-slate-800">{task.text}</p>

          <fieldset className="mt-5">
            <legend className="text-sm font-semibold text-slate-700">Tryb</legend>
            {modes ? (
              <ModeChoice name="task-dialog-mode" modes={taskModes} value={chosen?.key ?? ''} onChange={setMode} />
            ) : (
              <p className="mt-2 text-sm text-slate-500">Ładowanie…</p>
            )}
          </fieldset>

          <SessionOptions
            name="task-dialog-language"
            language={options.language}
            onLanguageChange={options.setLanguage}
            liveNotes={options.liveNotes}
            onLiveNotesChange={options.setLiveNotes}
          />

          {chosen && (
            <p className="mt-4 text-sm text-slate-600">
              {chosen.name} · {levelLabels[task.level]} · {minutes(chosen.totalSeconds)}
            </p>
          )}
          {error && (
            <p role="alert" className="mt-3 text-sm text-red-700">
              {error}
            </p>
          )}
          <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-slate-300 px-4 py-2 font-medium hover:bg-slate-100"
            >
              Anuluj
            </button>
            <button
              type="submit"
              disabled={busy || !chosen}
              className="rounded-md bg-indigo-600 px-4 py-2 font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              Rozpocznij sesję
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
