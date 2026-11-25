import { useState } from 'react';
import type { ObservationView } from '../api';

/**
 * "Notatki na żywo", state 2.1 (spec 005, "User interface"): short notes of
 * the agent with the criterion and a plus or minus mark, the newest first,
 * so a new note is visible without scrolling. Collapsible. `ended`: the
 * session is over, so an empty panel says that the session has no notes.
 */
export function LiveNotesPanel({ observations, ended = false }: { observations: ObservationView[]; ended?: boolean }) {
  const [open, setOpen] = useState(true);

  return (
    <section aria-labelledby="live-notes-title" className="rounded-lg border border-slate-200 bg-white">
      <h2 id="live-notes-title">
        <button
          type="button"
          aria-expanded={open}
          aria-controls="live-notes-list"
          onClick={() => setOpen((value) => !value)}
          className="flex w-full items-center justify-between px-4 py-3 text-left font-semibold hover:bg-slate-50"
        >
          <span>
            Notatki na żywo
            {!open && <span className="ml-1 font-normal text-slate-500">({observations.length})</span>}
          </span>
          <span aria-hidden="true" className="text-slate-500">
            {open ? '▴' : '▾'}
          </span>
        </button>
      </h2>
      {open && (
        <div id="live-notes-list" className="max-h-60 overflow-y-auto border-t border-slate-200">
          {observations.length === 0 ? (
            <p className="px-4 py-3 text-sm text-slate-500">
              {ended ? 'Brak notatek w tej sesji.' : 'Agent nie dodał jeszcze notatek.'}
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {[...observations].reverse().map((observation) => (
                <li key={observation.id} className="flex gap-3 px-4 py-2 text-sm">
                  <Mark sentiment={observation.sentiment} />
                  <div className="min-w-0">
                    <p className="font-medium text-slate-700">{observation.criterionName}</p>
                    <p className="text-slate-900">{observation.text}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}

function Mark({ sentiment }: { sentiment: ObservationView['sentiment'] }) {
  const positive = sentiment === 'POSITIVE';
  return (
    <span
      className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full font-bold ${
        positive ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'
      }`}
    >
      <span aria-hidden="true">{positive ? '+' : '−'}</span>
      <span className="sr-only">{positive ? 'Plus' : 'Minus'}</span>
    </span>
  );
}
