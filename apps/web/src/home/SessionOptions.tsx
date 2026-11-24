import type { Language } from '../api';
import { languageLabels } from '../labels';

const LANGUAGES: Language[] = ['PL', 'EN'];

interface SessionOptionsProps {
  /** Radio group name of the language. Each form needs its own. */
  name: string;
  /** Prefixes of the two legends, for example "3. " and "4. " in quick start. */
  numbers?: [string, string];
  language: Language;
  onLanguageChange: (language: Language) => void;
  liveNotes: boolean;
  onLiveNotesChange: (liveNotes: boolean) => void;
}

/**
 * Conversation language and live notes switch of both session forms
 * (spec 003/US3, "User interface"). The user interface stays Polish.
 */
export function SessionOptions({
  name,
  numbers = ['', ''],
  language,
  onLanguageChange,
  liveNotes,
  onLiveNotesChange,
}: SessionOptionsProps) {
  return (
    <>
      <fieldset className="mt-4">
        <legend className="text-sm font-semibold text-slate-700">{numbers[0]}Język rozmowy</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {LANGUAGES.map((value) => (
            <label
              key={value}
              className={`cursor-pointer rounded-md border px-4 py-2 text-sm font-medium focus-within:ring-2 focus-within:ring-indigo-500 ${
                language === value ? 'border-indigo-600 bg-indigo-50 text-indigo-800' : 'border-slate-300 hover:bg-slate-50'
              }`}
            >
              <input
                type="radio"
                name={name}
                value={value}
                checked={language === value}
                onChange={() => onLanguageChange(value)}
                className="sr-only"
              />
              {languageLabels[value]}
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="mt-4">
        <legend className="text-sm font-semibold text-slate-700">{numbers[1]}Notatki na żywo</legend>
        <label className="mt-2 flex cursor-pointer items-center gap-3">
          <input
            type="checkbox"
            role="switch"
            checked={liveNotes}
            onChange={(event) => onLiveNotesChange(event.target.checked)}
            className="peer sr-only"
          />
          <span
            aria-hidden="true"
            className={`relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-indigo-500 peer-focus-visible:ring-offset-2 ${
              liveNotes ? 'bg-indigo-600' : 'bg-slate-300'
            }`}
          >
            <span
              className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
                liveNotes ? 'translate-x-5' : 'translate-x-0.5'
              }`}
            />
          </span>
          <span className="text-sm">Pokazuj notatki na żywo</span>
        </label>
        <p className="mt-1 text-xs text-slate-500">Krótkie uwagi agenta w osobnym panelu obok rozmowy.</p>
      </fieldset>
    </>
  );
}
