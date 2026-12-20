import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { api, ApiError, type MessageView, type SessionDetails } from '../api';
import { BoardPanel } from '../components/BoardPanel';
import { dateTime, languageLabels, levelLabels, modeLabels, sessionStatusLabels } from '../labels';
import { LiveNotesPanel } from '../session/LiveNotesPanel';
import { RequirementsList } from '../session/RequirementsList';
import type { HomeLocationState } from './HomePage';

type View = { kind: 'loading' } | { kind: 'not-found' } | { kind: 'error' } | { kind: 'ready'; details: SessionDetails };

const cardClass = 'rounded-lg border border-slate-200 bg-white p-4 shadow-sm sm:p-5';

const messages = {
  /** The toast on the home page after a delete (spec 008/R7). */
  deleted: 'Usunięto sesję.',
};

/**
 * "Zobacz rozmowę i tablice" (spec 008, "User interface"): the conversation,
 * the read-only board of each phase that ran, the requirements and the live
 * notes of a session, read over REST. The delete with a confirmation is here too.
 */
export function SessionDetailsPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const [view, setView] = useState<View>({ kind: 'loading' });
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  useEffect(() => {
    let active = true;
    api
      .sessionDetails(id)
      .then((details) => active && setView({ kind: 'ready', details }))
      .catch((error: unknown) => {
        if (active) setView({ kind: error instanceof ApiError && error.status === 404 ? 'not-found' : 'error' });
      });
    return () => {
      active = false;
    };
  }, [id]);

  if (view.kind === 'loading') {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 p-4 text-slate-700">
        <p role="status">Ładowanie sesji…</p>
      </main>
    );
  }
  if (view.kind !== 'ready') {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-3 bg-slate-50 p-4 text-slate-700">
        <p role="alert">{view.kind === 'not-found' ? 'Nie znaleziono sesji.' : 'Nie udało się wczytać sesji. Odśwież stronę.'}</p>
        <Link to="/" className="font-medium text-indigo-700 underline">
          Wróć na stronę główną
        </Link>
      </main>
    );
  }

  const { details } = view;
  const ranPhases = details.phases.filter((phase) => phase.startedAt !== null);
  // Before the end the session screen shows the brief or the live interview, not a result.
  const live = details.status === 'CREATED' || details.status === 'IN_PROGRESS';
  const historyState: HomeLocationState = { tab: 'history' };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <main className="mx-auto w-full max-w-5xl space-y-4 p-4 sm:p-6">
        <section className={cardClass}>
          <h1 className="text-2xl font-bold">Rozmowa i tablice</h1>
          <p className="mt-3 font-semibold">
            {details.task.number}. {details.task.title}
          </p>
          <p className="text-sm text-slate-600">
            {modeLabels[details.mode] ?? details.mode} · {levelLabels[details.level]} · język{' '}
            {languageLabels[details.language]}
          </p>
          <p className="text-sm text-slate-600">
            {dateTime(details.createdAt)} · {sessionStatusLabels[details.status]}
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <Link
              to={`/sessions/${details.id}`}
              className="rounded-md border border-slate-300 px-4 py-2 font-medium hover:bg-slate-100"
            >
              {live ? 'Wróć do sesji' : 'Wróć do wyniku'}
            </Link>
            <Link
              to="/"
              state={historyState}
              className="rounded-md border border-slate-300 px-4 py-2 font-medium hover:bg-slate-100"
            >
              Historia sesji
            </Link>
            {details.status !== 'IN_PROGRESS' && (
              <button
                type="button"
                onClick={() => setConfirmingDelete(true)}
                className="rounded-md border border-red-300 px-4 py-2 font-medium text-red-700 hover:bg-red-50"
              >
                Usuń sesję
              </button>
            )}
          </div>
        </section>

        {ranPhases.length === 0 ? (
          <p className={`${cardClass} text-sm text-slate-600`}>Sesja nie została rozpoczęta, więc nie ma tablic.</p>
        ) : (
          ranPhases.map((phase) => (
            // BoardPanel has its own header with the phase name.
            <section key={phase.id} aria-label={`Tablica: ${phase.name}`}>
              <BoardPanel
                phase={phase}
                readOnly
                send={() => Promise.reject(new Error('The session is read only'))}
                reload={() => Promise.resolve(undefined)}
              />
            </section>
          ))
        )}

        <div className="grid gap-4 lg:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-4">
            <RequirementsList
              requirements={details.requirements}
              phases={details.phases}
              startedAt={details.startedAt}
              ended={!live}
            />
            {details.liveNotes && <LiveNotesPanel observations={details.observations} ended={!live} />}
          </div>
          <Conversation messages={details.messages} />
        </div>
      </main>
      {confirmingDelete && (
        <DeleteSessionDialog
          onCancel={() => setConfirmingDelete(false)}
          onConfirm={async () => {
            await api.deleteSession(details.id);
            const deletedState: HomeLocationState = { ...historyState, notice: messages.deleted };
            void navigate('/', { state: deletedState });
          }}
        />
      )}
    </div>
  );
}

/** The whole conversation, read only. */
function Conversation({ messages }: { messages: MessageView[] }) {
  return (
    <section aria-label="Rozmowa" className="rounded-lg border border-slate-200 bg-white">
      <h2 className="border-b border-slate-200 px-4 py-3 font-semibold">Rozmowa</h2>
      {messages.length === 0 ? (
        <p className="px-4 py-3 text-sm text-slate-500">W tej sesji nie było wiadomości.</p>
      ) : (
        <ol className="space-y-3 p-4">
          {messages.map((message) => (
            <li key={message.id} className={message.role === 'USER' ? 'flex justify-end' : 'flex justify-start'}>
              <div
                className={
                  message.role === 'USER'
                    ? 'max-w-[85%] rounded-lg bg-indigo-600 px-3 py-2 text-white'
                    : 'max-w-[85%] rounded-lg bg-slate-100 px-3 py-2 text-slate-900'
                }
              >
                <span className="sr-only">{message.role === 'USER' ? 'Ty: ' : 'Agent: '}</span>
                <p className="whitespace-pre-line break-words">{message.text}</p>
                {message.source === 'VOICE' && <p className="mt-1 text-xs opacity-80">z nagrania głosowego</p>}
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

interface DeleteSessionDialogProps {
  onCancel: () => void;
  onConfirm: () => Promise<void>;
}

/** The confirmation of the delete (spec 008, "User interface"): it says that the delete cannot be undone. */
function DeleteSessionDialog({ onCancel, onConfirm }: DeleteSessionDialogProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const confirm = () => {
    setBusy(true);
    setError('');
    onConfirm().catch((failure: unknown) => {
      setError(
        failure instanceof ApiError && failure.status === 409
          ? 'Nie można usunąć sesji, która trwa.'
          : 'Nie udało się usunąć sesji. Spróbuj ponownie.',
      );
      setBusy(false);
    });
  };

  return (
    <div className="fixed inset-0 z-10 flex items-center justify-center bg-slate-900/40 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="delete-session-title"
        className="w-full max-w-md rounded-lg bg-white p-5 shadow-lg"
      >
        <h2 id="delete-session-title" className="text-lg font-semibold">
          Usunąć sesję?
        </h2>
        <p className="mt-2 text-slate-700">
          Usuniemy rozmowę, tablice, wymagania, notatki i wynik tej sesji. Tej operacji nie można cofnąć.
        </p>
        {error && (
          <p role="alert" className="mt-3 text-sm text-red-700">
            {error}
          </p>
        )}
        <div className="mt-5 flex flex-wrap justify-end gap-3">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="rounded-md border border-slate-300 px-4 py-2 font-medium hover:bg-slate-100 disabled:opacity-50"
          >
            Nie, wróć
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={confirm}
            className="rounded-md bg-red-600 px-4 py-2 font-medium text-white hover:bg-red-700 disabled:opacity-50"
          >
            Tak, usuń sesję
          </button>
        </div>
      </div>
    </div>
  );
}
