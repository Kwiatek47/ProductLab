import { type RefObject, useEffect, useRef, useState } from 'react';
import { api, type Progress } from '../api';

/** Categorical colours in a fixed order, one per criterion (the 8 criteria of all phases fit). */
const SERIES_COLORS = ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4', '#008300', '#6250d6', '#e34948'];

const CHART = { width: 600, height: 240, left: 36, right: 16, top: 12, bottom: 28 };
const PLOT_HEIGHT = CHART.height - CHART.top - CHART.bottom;
const SCORES = [1, 2, 3, 4, 5];
/** Vertical shift between criteria in pixels, so equal scores do not hide each other. */
const SERIES_SHIFT = 3;
const CHART_TITLE = 'Kryteria w kolejnych sesjach (1 do 5)';

type Criterion = Progress['criteria'][number];

/** "+8", "−12" (with a minus sign) or "0". */
function signed(value: number | null): string {
  if (!value) return '0';
  return value > 0 ? `+${value}` : `−${Math.abs(value)}`;
}

function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString('pl-PL');
}

/** Every session with a score, in date order: the x axis of the chart and the table columns. */
function sessionsOf(criteria: Criterion[]): { sessionId: string; date: string }[] {
  const sessions = new Map<string, string>();
  for (const criterion of criteria) {
    for (const { sessionId, date } of criterion.scores) sessions.set(sessionId, date);
  }
  return [...sessions].map(([sessionId, date]) => ({ sessionId, date })).sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Tab "Postępy" of artboard "2. Strona główna" (spec 008, "User interface"):
 * tiles for sessions, average score, solved tasks and points since the first
 * session, and the chart of every criterion over the sessions.
 */
export function ProgressTab() {
  const [progress, setProgress] = useState<Progress | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    let active = true;
    api
      .progress()
      .then((loaded) => active && setProgress(loaded))
      .catch(() => active && setLoadFailed(true));
    return () => {
      active = false;
    };
  }, []);

  if (loadFailed) {
    return (
      <p role="alert" className="text-sm text-red-700">
        Nie udało się wczytać postępów. Odśwież stronę.
      </p>
    );
  }
  if (!progress) return <p className="text-sm text-slate-500">Ładowanie postępów…</p>;

  return (
    <div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Tile label="Sesje" value={String(progress.sessions)} />
        <Tile label="Średni wynik" value={`${progress.averageScore ?? 0}/100`} />
        <Tile label="Rozwiązane zadania" value={`${progress.solvedTasks}/${progress.activeTasks}`} />
        <Tile label="Punkty od pierwszej sesji" value={signed(progress.scoreChange)} />
      </div>
      <h2 className="mt-6 text-base font-semibold">{CHART_TITLE}</h2>
      {progress.criteria.length === 0 ? (
        <p className="mt-2 text-sm text-slate-500">Brak danych. Wykresy pojawią się po pierwszej ocenionej sesji.</p>
      ) : (
        <CriteriaChart criteria={progress.criteria} />
      )}
    </div>
  );
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div data-tile className="rounded-lg border border-slate-200 bg-slate-50 p-3">
      <p className="text-xs font-medium text-slate-600">{label}</p>
      <p data-value className="mt-1 text-2xl font-bold tabular-nums">
        {value}
      </p>
    </div>
  );
}

/** The width of the element in CSS pixels, so the chart text keeps its size on a phone. */
function useWidth(fallback: number): [RefObject<HTMLDivElement | null>, number] {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(fallback);
  useEffect(() => {
    const element = ref.current;
    if (!element || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      if (element.clientWidth > 0) setWidth(element.clientWidth);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}

function CriteriaChart({ criteria }: { criteria: Criterion[] }) {
  const [containerRef, containerWidth] = useWidth(CHART.width);
  const width = Math.max(280, containerWidth);
  const plotWidth = width - CHART.left - CHART.right;
  const sessions = sessionsOf(criteria);
  const x = (index: number) =>
    CHART.left + (sessions.length === 1 ? plotWidth / 2 : (index / (sessions.length - 1)) * plotWidth);
  const y = (score: number) => CHART.top + ((5 - score) / 4) * PLOT_HEIGHT;
  // With many sessions only every n-th session number fits under the axis (about 40 px per label).
  const labelStep = Math.ceil(sessions.length / Math.max(1, Math.floor(plotWidth / 40)));
  const series = criteria.map((criterion, index) => {
    const byIndex = sessions.map(({ sessionId }) => criterion.scores.find((score) => score.sessionId === sessionId));
    // Scores are whole numbers, so lines often lie on each other. A small shift per criterion keeps each one visible.
    const shift = (index - (criteria.length - 1) / 2) * SERIES_SHIFT;
    return {
      criterion,
      color: SERIES_COLORS[index % SERIES_COLORS.length] ?? '#475569',
      byIndex,
      y: (score: number) => y(score) + shift,
    };
  });

  return (
    <div ref={containerRef} className="mt-2">
      <svg
        role="img"
        aria-label={`${CHART_TITLE}. Tabela z wynikami jest pod wykresem.`}
        viewBox={`0 0 ${width} ${CHART.height}`}
        width="100%"
        height={CHART.height}
        className="block"
      >
        {SCORES.map((score) => (
          <g key={score}>
            <line x1={CHART.left} x2={width - CHART.right} y1={y(score)} y2={y(score)} stroke="#e2e8f0" strokeWidth={1} />
            <text x={CHART.left - 10} y={y(score)} textAnchor="end" dominantBaseline="middle" fontSize={12} fill="#64748b">
              {score}
            </text>
          </g>
        ))}
        {sessions.map(({ sessionId }, index) =>
          index % labelStep === 0 || index === sessions.length - 1 ? (
            <text key={sessionId} x={x(index)} y={CHART.height - 8} textAnchor="middle" fontSize={12} fill="#64748b">
              {index + 1}
            </text>
          ) : null,
        )}
        {series.map(({ criterion, color, byIndex, y: seriesY }) => (
          <g
            key={criterion.key}
            data-criterion={criterion.key}
            data-scores={byIndex.flatMap((score) => (score ? [score.score] : [])).join(',')}
          >
            <path d={linePath(byIndex, x, seriesY)} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" />
            {byIndex.map((score, index) =>
              score ? (
                <circle key={score.sessionId} cx={x(index)} cy={seriesY(score.score)} r={4} fill={color} stroke="#ffffff" strokeWidth={2}>
                  <title>{`${criterion.name}, sesja ${index + 1} (${shortDate(score.date)}): ${score.score}/5`}</title>
                </circle>
              ) : null,
            )}
          </g>
        ))}
      </svg>
      <p className="text-center text-xs text-slate-500">Kolejne ocenione sesje</p>

      <ul aria-label="Legenda" className="mt-3 grid gap-x-8 gap-y-2 sm:grid-cols-2">
        {series.map(({ criterion, color }) => {
          const first = criterion.scores[0]?.score ?? 0;
          const last = criterion.scores[criterion.scores.length - 1]?.score ?? 0;
          return (
            <li key={criterion.key} className="flex items-center gap-2 text-sm">
              <svg aria-hidden="true" viewBox="0 0 10 10" className="h-2.5 w-2.5 shrink-0">
                <circle cx={5} cy={5} r={5} fill={color} />
              </svg>
              <span className="min-w-0 flex-1">{criterion.name}</span>
              <span className="font-semibold tabular-nums">{`${last}/5`}</span>
              <span className="w-8 text-right text-slate-600 tabular-nums" title="Zmiana od pierwszej oceny">
                {signed(last - first)}
              </span>
            </li>
          );
        })}
      </ul>

      <div className="mt-4 overflow-x-auto">
        <table className="w-full text-sm">
          <caption className="sr-only">Wyniki kryteriów w kolejnych sesjach</caption>
          <thead>
            <tr className="border-b border-slate-200 text-left text-slate-600">
              <th scope="col" className="py-1 pr-3 font-medium">
                Kryterium
              </th>
              {sessions.map(({ sessionId, date }, index) => (
                <th key={sessionId} scope="col" title={shortDate(date)} className="px-2 py-1 text-center font-medium whitespace-nowrap">
                  {`Sesja ${index + 1}`}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {series.map(({ criterion, byIndex }) => (
              <tr key={criterion.key} className="border-b border-slate-100">
                <th scope="row" className="py-1 pr-3 text-left font-normal">
                  {criterion.name}
                </th>
                {byIndex.map((score, index) => (
                  <td key={sessions[index]?.sessionId} className="px-2 py-1 text-center tabular-nums">
                    {score ? score.score : '—'}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** The SVG path through the scores; a session without a score breaks the line. */
function linePath(
  byIndex: ({ score: number } | undefined)[],
  x: (index: number) => number,
  y: (score: number) => number,
): string {
  let path = '';
  let drawing = false;
  byIndex.forEach((score, index) => {
    if (!score) {
      drawing = false;
      return;
    }
    path += `${drawing ? 'L' : 'M'}${x(index)},${y(score.score)} `;
    drawing = true;
  });
  return path.trim();
}
