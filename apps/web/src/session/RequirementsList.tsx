import type { PhaseSummary, RequirementView } from '../api';

interface RequirementsListProps {
  requirements: RequirementView[];
  phases: PhaseSummary[];
  /** Session start, ISO time. The time of a requirement is counted from it. */
  startedAt: string | null;
  /** The session has ended: an empty list says that no requirement came, not that one will come. */
  ended?: boolean;
}

/**
 * "Nowe wymagania" next to the board, state 2.1 (spec 005, "User interface").
 * Each released requirement shows its phase and the time since the session start.
 */
export function RequirementsList({ requirements, phases, startedAt, ended = false }: RequirementsListProps) {
  return (
    <section aria-labelledby="requirements-title" className="rounded-lg border border-slate-200 bg-white">
      <h2 id="requirements-title" className="border-b border-slate-200 px-4 py-3 font-semibold">
        Nowe wymagania
      </h2>
      {requirements.length === 0 ? (
        <p className="px-4 py-3 text-sm text-slate-500">
          {ended ? 'Brak nowych wymagań w tej sesji.' : 'Agent doda tu nowe wymagania w trakcie sesji.'}
        </p>
      ) : (
        <ol className="divide-y divide-slate-100">
          {requirements.map((requirement) => (
            <li key={requirement.id} className="px-4 py-3">
              <p className="text-slate-900">{requirement.text}</p>
              <p className="mt-1 text-xs text-slate-500">
                {phases.find((phase) => phase.id === requirement.phaseId)?.name ?? 'Faza'} ·{' '}
                {elapsed(startedAt, requirement.releasedAt)} od startu
              </p>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

/** "05:07" for 5 minutes and 7 seconds after the start. */
function elapsed(startedAt: string | null, at: string): string {
  const seconds = startedAt ? Math.max(0, Math.floor((Date.parse(at) - Date.parse(startedAt)) / 1000)) : 0;
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(Math.floor(seconds / 60))}:${pad(seconds % 60)}`;
}
