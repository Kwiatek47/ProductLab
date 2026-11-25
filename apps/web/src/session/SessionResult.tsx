import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { api, ApiError, type EvaluationView, type SessionState } from '../api';
import { languageLabels, levelLabels, modeLabels } from '../labels';

interface SessionResultProps {
  /** An ended session: EVALUATING, COMPLETED, EVALUATION_FAILED or ABANDONED. */
  state: SessionState;
  /** Shown below the state, for example the read-only board (spec 004/R8). */
  children?: ReactNode;
}

/**
 * The end states of the session screen (spec 007, page "Sesja: stany"):
 * 3.2 evaluating, 3.3 result, 3.4 failed with "Oceń ponownie" and 3.5
 * abandoned. The session page switches between them on `session:status`.
 */
export function SessionResult({ state, children }: SessionResultProps) {
  return (
    <main className="mx-auto w-full max-w-5xl flex-1 space-y-4 p-4 sm:p-6">
      {state.status === 'COMPLETED' ? (
        <CompletedResult state={state} />
      ) : (
        <StatusCard sessionId={state.id} status={state.status} />
      )}
      {children}
    </main>
  );
}

const cardClass = 'rounded-lg border border-slate-200 bg-white p-5 shadow-sm sm:p-6';

/** "Zobacz rozmowę i tablice" (spec 008): the conversation, the boards and the delete. */
function DetailsLink({ sessionId }: { sessionId: string }) {
  return (
    <Link
      to={`/sessions/${sessionId}/details`}
      className="inline-block rounded-md bg-indigo-600 px-4 py-2 font-medium text-white hover:bg-indigo-700"
    >
      Zobacz rozmowę i tablice
    </Link>
  );
}

function HomeLink() {
  return (
    <Link
      to="/"
      className="inline-block rounded-md border border-slate-300 px-4 py-2 font-medium text-slate-800 hover:bg-slate-100"
    >
      Wróć na stronę główną
    </Link>
  );
}

/** States 3.2, 3.4 and 3.5: a title, a short text and the link home. 3.4 also has "Oceń ponownie". */
function StatusCard({ sessionId, status }: { sessionId: string; status: SessionState['status'] }) {
  const content =
    status === 'ABANDONED'
      ? {
          title: 'Sesja porzucona',
          text: 'W sesji nie było żadnej wiadomości ani elementu na tablicy, więc nie dostała oceny.',
        }
      : status === 'EVALUATION_FAILED'
        ? {
            title: 'Nie udało się ocenić sesji',
            text: 'Twoja rozmowa i tablice są zapisane. Nic nie zostało utracone.',
          }
        : {
            title: 'Oceniamy Twoją sesję',
            text: 'To może potrwać chwilę. Możesz zamknąć tę stronę: wynik pojawi się tutaj i w historii sesji.',
          };
  return (
    <section className={cardClass}>
      {status === 'EVALUATING' && (
        <span className="mb-3 flex gap-1" aria-hidden="true">
          <span className="h-2 w-2 animate-bounce rounded-full bg-indigo-400" />
          <span className="h-2 w-2 animate-bounce rounded-full bg-indigo-400 [animation-delay:150ms]" />
          <span className="h-2 w-2 animate-bounce rounded-full bg-indigo-400 [animation-delay:300ms]" />
        </span>
      )}
      <h1 className="text-2xl font-bold">{content.title}</h1>
      <p className="mt-3 text-slate-700">{content.text}</p>
      {status === 'EVALUATION_FAILED' ? (
        <RetryEvaluation sessionId={sessionId} />
      ) : (
        <div className="mt-5 flex flex-wrap gap-3">
          <DetailsLink sessionId={sessionId} />
          <HomeLink />
        </div>
      )}
    </section>
  );
}

/**
 * "Oceń ponownie" in state 3.4 (spec 007/R8). The screen changes only on the
 * server's `session:status` (or the state after a reconnect), so a fast
 * second failure always shows 3.4 again. After 202, or 409 (a retry in
 * another tab already changed the status), the button stays blocked until
 * that status comes; this also stops a double click.
 */
function RetryEvaluation({ sessionId }: { sessionId: string }) {
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState(false);

  const retry = () => {
    setSending(true);
    setFailed(false);
    api.retryEvaluation(sessionId).catch((error: unknown) => {
      if (error instanceof ApiError && error.status === 409) return;
      setFailed(true);
      setSending(false);
    });
  };

  return (
    <>
      {failed && (
        <p role="alert" className="mt-3 text-sm text-red-700">
          Nie udało się ponowić oceny. Spróbuj jeszcze raz.
        </p>
      )}
      <div className="mt-5 flex flex-wrap gap-3">
        <button
          type="button"
          onClick={retry}
          disabled={sending}
          className="rounded-md bg-indigo-600 px-4 py-2 font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
        >
          Oceń ponownie
        </button>
        <DetailsLink sessionId={sessionId} />
        <HomeLink />
      </div>
    </>
  );
}

type Loaded = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; evaluation: EvaluationView };

/** State 3.3 "Wynik · COMPLETED". */
function CompletedResult({ state }: { state: SessionState }) {
  const [loaded, setLoaded] = useState<Loaded>({ kind: 'loading' });
  /** Grows with each "Spróbuj ponownie": the result loads again. */
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    api
      .evaluation(state.id)
      .then((evaluation) => current && setLoaded({ kind: 'ready', evaluation }))
      .catch(() => current && setLoaded({ kind: 'error' }));
    return () => {
      current = false;
    };
  }, [state.id, attempt]);

  const retry = () => {
    setLoaded({ kind: 'loading' });
    setAttempt((value) => value + 1);
  };

  if (loaded.kind === 'loading') {
    return (
      <section className={cardClass}>
        <p role="status" className="text-slate-700">
          Wczytujemy wynik…
        </p>
      </section>
    );
  }
  if (loaded.kind === 'error') {
    return (
      <section className={cardClass}>
        <p role="alert" className="text-red-700">
          Nie udało się wczytać wyniku.
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={retry}
            className="rounded-md bg-indigo-600 px-4 py-2 font-medium text-white hover:bg-indigo-700"
          >
            Spróbuj ponownie
          </button>
          <HomeLink />
        </div>
      </section>
    );
  }

  const { evaluation } = loaded;
  return (
    <>
      <section className={cardClass}>
        <h1 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Wynik sesji</h1>
        <p className="mt-2 flex items-baseline gap-2">
          <span className="text-5xl font-bold text-indigo-700">{evaluation.overallScore}</span>
          <span className="text-lg text-slate-600">na 100</span>
        </p>
        <p className="mt-4 font-semibold">
          {state.task.number}. {state.task.title}
        </p>
        <p className="text-sm text-slate-600">
          {modeLabels[state.mode] ?? state.mode} · {levelLabels[state.level]} · język {languageLabels[state.language]}
        </p>
        <div className="mt-5 flex flex-wrap gap-3">
          <DetailsLink sessionId={state.id} />
          <HomeLink />
        </div>
      </section>

      <div className="grid gap-4 md:grid-cols-2">
        <TextList title="Mocne strony" items={evaluation.strengths} tone="positive" />
        <TextList title="Do poprawy" items={evaluation.improvements} tone="negative" />
      </div>

      {evaluation.phases.map((phase) => (
        <section key={phase.key} aria-label={phase.name} className={cardClass}>
          <h2 className="text-lg font-semibold">{phase.name}</h2>
          <ul className="mt-3 divide-y divide-slate-100">
            {phase.criteria.map((criterion) => (
              <li key={criterion.key} className="py-3">
                <div className="flex items-center justify-between gap-3">
                  <span className="font-medium">{criterion.name}</span>
                  <span className="rounded-full bg-indigo-50 px-3 py-0.5 text-sm font-semibold text-indigo-700">
                    {criterion.score}/5
                  </span>
                </div>
                <p className="mt-1 text-sm text-slate-700">{criterion.justification}</p>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}

function TextList({ title, items, tone }: { title: string; items: string[]; tone: 'positive' | 'negative' }) {
  return (
    <section aria-label={title} className={cardClass}>
      <h2 className={tone === 'positive' ? 'font-semibold text-emerald-700' : 'font-semibold text-amber-700'}>{title}</h2>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-slate-700">
        {items.map((item, index) => (
          // The texts may repeat, so the position is part of the key.
          <li key={`${index}-${item}`}>{item}</li>
        ))}
      </ul>
    </section>
  );
}
