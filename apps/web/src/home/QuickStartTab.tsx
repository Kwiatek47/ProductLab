import { useState, type FormEvent } from 'react';
import type { Language, Level, ModesResponse } from '../api';
import { levelLabels, minutes } from '../labels';
import { ModeChoice } from './ModeChoice';
import { SessionOptions } from './SessionOptions';
import { useSessionOptions } from './use-session-options';
import { useStartSession } from './use-start-session';

interface QuickStartTabProps {
  modes: ModesResponse | null;
  modesFailed: boolean;
  /** The user's default conversation language (spec 003/R6). */
  defaultLanguage: Language;
}

const LEVELS: Level[] = ['JUNIOR', 'MID', 'SENIOR'];

/**
 * Tab "Szybki start" (spec 003, "User interface"): 1. mode, 2. level,
 * 3. language, 4. live notes, a summary and "Wylosuj i zacznij". The API
 * draws the task (spec 003/R3).
 */
export function QuickStartTab({ modes, modesFailed, defaultLanguage }: QuickStartTabProps) {
  const [chosenMode, setChosenMode] = useState('');
  const [level, setLevel] = useState<Level>('MID');
  const options = useSessionOptions(defaultLanguage);
  const { start, busy, error } = useStartSession();
  const mode = modes?.modes.find((candidate) => candidate.key === chosenMode) ?? modes?.modes[0];

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (mode) start({ mode: mode.key, level, language: options.language, liveNotes: options.liveNotes });
  };

  return (
    <form onSubmit={submit}>
      <fieldset>
        <legend className="text-sm font-semibold text-slate-700">1. Tryb</legend>
        {modes ? (
          <ModeChoice name="quick-start-mode" modes={modes.modes} value={mode?.key ?? ''} onChange={setChosenMode} />
        ) : (
          <p className="mt-2 text-sm text-slate-500">{modesFailed ? '' : 'Ładowanie…'}</p>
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

      <SessionOptions
        name="quick-start-language"
        numbers={['3. ', '4. ']}
        language={options.language}
        onLanguageChange={options.setLanguage}
        liveNotes={options.liveNotes}
        onLiveNotesChange={options.setLiveNotes}
      />

      {mode && (
        <p className="mt-4 text-sm text-slate-600">
          {mode.name} · {levelLabels[level]} · {minutes(mode.totalSeconds)}
        </p>
      )}
      {(error || modesFailed) && (
        <p role="alert" className="mt-3 text-sm text-red-700">
          {error || 'Nie udało się wczytać trybów. Odśwież stronę.'}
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
