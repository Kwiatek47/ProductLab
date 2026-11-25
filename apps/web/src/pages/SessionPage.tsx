import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import {
  api,
  notifyUnauthorized,
  type AgentAudio,
  type MessageView,
  type ObservationView,
  type PhaseChange,
  type PhaseProposal,
  type RequirementView,
  type SessionState,
  type SessionStatus,
} from '../api';
import { BoardPanel, type BoardUpdate } from '../components/BoardPanel';
import { languageLabels, levelLabels, minutes, modeLabels } from '../labels';
import { LiveNotesPanel } from '../session/LiveNotesPanel';
import { PhaseProposalCard } from '../session/PhaseProposalCard';
import { RequirementsList } from '../session/RequirementsList';
import { SessionResult } from '../session/SessionResult';
import { openSessionSocket, SocketError, type SessionSocket } from '../session-socket';
import { AgentVoice } from '../voice/agent-voice';
import type { Recording } from '../voice/recorder';
import { SpeakerSwitch } from '../voice/SpeakerSwitch';
import { TalkButton } from '../voice/TalkButton';
import { isWarning, useSessionTime } from '../session-time';
import { EndSessionDialog } from './EndSessionDialog';
import { SessionClocks } from './SessionClocks';

type View =
  | { kind: 'loading' }
  | { kind: 'not-found' }
  | { kind: 'error' }
  | { kind: 'ready'; state: SessionState };

const MAX_MESSAGE_LENGTH = 2000;

/**
 * Session screen, artboard "3. Sesja". Brief before the start (state 1.1),
 * then the board and the conversation (state 1.2), the requirements list
 * and the live notes panel (2.1), the clocks, the warning (2.5), the lost
 * connection (2.4), the end (3.1), the phase change proposal (2.3), and the
 * end states 3.2 to 3.5 (spec 007).
 */
export function SessionPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const [view, setView] = useState<View>({ kind: 'loading' });
  const socketRef = useRef<SessionSocket | null>(null);
  /** False while the connection is lost (state 2.4): actions are disabled. */
  const [connected, setConnected] = useState(true);
  /** True after `timer:warning` (state 2.5). */
  const [warned, setWarned] = useState(false);
  const [confirmingEnd, setConfirmingEnd] = useState(false);
  const [agentSpeaking, setAgentSpeaking] = useState(false);
  const agentVoiceRef = useRef<AgentVoice | null>(null);
  /** Sends the unsent board changes at once (BoardPanel `syncRef`). */
  const boardSyncRef = useRef<(() => Promise<void>) | undefined>(undefined);

  useEffect(() => {
    const socket = openSessionSocket();
    socketRef.current = socket;
    const agentVoice = new AgentVoice(true, setAgentSpeaking);
    agentVoiceRef.current = agentVoice;
    const update = (change: (state: SessionState) => SessionState) =>
      setView((current) => (current.kind === 'ready' ? { kind: 'ready', state: change(current.state) } : current));

    // Joined again after every reconnect: the acknowledgement holds the full state.
    // A message, requirement or note can arrive just before it, so items already shown are kept.
    const join = () => {
      socket
        .request<SessionState>('session:join', { sessionId: id })
        .then((state) => {
          setConnected(true);
          agentVoice.setEnabled(state.voiceOutput && state.status === 'IN_PROGRESS');
          setView((current) =>
            current.kind === 'ready' ? { kind: 'ready', state: keepShownItems(state, current.state) } : { kind: 'ready', state },
          );
        })
        .catch((error: unknown) =>
          setView({ kind: error instanceof SocketError && error.code === 'NOT_FOUND' ? 'not-found' : 'error' }),
        );
    };
    const unsubscribe = [
      socket.on('connect', join),
      socket.on<{ data?: { code?: string } }>('connect_error', (error) => {
        if (error.data?.code === 'UNAUTHORIZED') notifyUnauthorized();
      }),
      socket.on<MessageView>('message:new', (message) =>
        update((state) => ({ ...state, messages: withItem(state.messages, message) })),
      ),
      socket.on<RequirementView>('requirement:new', (requirement) =>
        update((state) => ({ ...state, requirements: withItem(state.requirements, requirement) })),
      ),
      socket.on<ObservationView>('observation:new', (observation) =>
        update((state) => ({ ...state, observations: withItem(state.observations, observation) })),
      ),
      socket.on<{ active: boolean }>('agent:thinking', ({ active }) =>
        update((state) => ({ ...state, agentThinking: active })),
      ),
      socket.on<{ status: SessionStatus }>('session:status', ({ status }) => {
        // A started session has the voice on (spec 006/R8): the speaker switch works only in IN_PROGRESS,
        // so it cannot be off yet. The server sends this before the first turn and its audio.
        // After the end the agent voice stops (spec 006, with 005/R16).
        agentVoice.setEnabled(status === 'IN_PROGRESS');
        update((state) => withStatus(state, status));
      }),
      socket.on<PhaseProposal>('phase:proposed', (proposal) =>
        update((state) => ({ ...state, pendingPhaseProposal: proposal })),
      ),
      socket.on<PhaseChange>('phase:changed', (change) => update((state) => withPhaseChange(state, change))),
      socket.on<AgentAudio>('agent:audio', (audio) => agentVoice.enqueue(audio)),
      socket.on('disconnect', () => setConnected(false)),
      socket.on('timer:warning', () => setWarned(true)),
    ];
    return () => {
      unsubscribe.forEach((stop) => stop());
      socket.close();
      socketRef.current = null;
      agentVoice.stop();
      agentVoiceRef.current = null;
    };
  }, [id]);

  if (view.kind === 'loading') return <CenteredText text="Ładowanie sesji…" />;
  if (view.kind === 'not-found' || view.kind === 'error') {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-3 bg-slate-50 p-4 text-slate-700">
        <p role="alert">{view.kind === 'not-found' ? 'Nie znaleziono sesji.' : 'Nie udało się połączyć z sesją.'}</p>
        <Link to="/" className="font-medium text-indigo-700 underline">
          Wróć do strony głównej
        </Link>
      </main>
    );
  }

  const { state } = view;
  const request = <T,>(event: string, payload?: unknown): Promise<T> => {
    const socket = socketRef.current;
    return socket ? socket.request<T>(event, payload) : Promise.reject(new Error('No connection'));
  };
  const showMessage = (message: MessageView) =>
    setView((current) =>
      current.kind === 'ready'
        ? { kind: 'ready', state: { ...current.state, messages: withItem(current.state.messages, message) } }
        : current,
    );
  // The phase the user works on: the active one, else the last started one.
  const boardPhase =
    state.phases.find((phase) => phase.status === 'ACTIVE') ??
    [...state.phases].reverse().find((phase) => phase.startedAt !== null) ??
    state.phases[0];
  const voice: VoiceControls = {
    agentSpeaking,
    onToggle: async (enabled) => {
      await request('voice:output', { enabled });
      agentVoiceRef.current?.setEnabled(enabled);
      setView((current) =>
        current.kind === 'ready' ? { kind: 'ready', state: { ...current.state, voiceOutput: enabled } } : current,
      );
    },
    onRecordingChange: (active) => {
      agentVoiceRef.current?.setRecording(active);
      request('voice:recording', { active }).catch(() => undefined);
    },
    onSend: async ({ audio, mimeType, durationMs }) => {
      try {
        showMessage(await request<MessageView>('voice:send', { audio, mimeType, durationMs }));
      } finally {
        // voice:send ends the recording on the server too.
        agentVoiceRef.current?.setRecording(false);
      }
    },
  };

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900">
      <SessionHeader
        state={state}
        warned={warned}
        canEnd={connected && state.status === 'IN_PROGRESS'}
        onEnd={() => setConfirmingEnd(true)}
      />
      {state.status === 'IN_PROGRESS' && (
        <StatusBanners state={state} warned={warned} connected={connected} />
      )}
      {state.status === 'IN_PROGRESS' && state.pendingPhaseProposal && (
        <PhaseProposalCard
          proposal={state.pendingPhaseProposal}
          connected={connected}
          onRespond={async (accept) => {
            // The board of the ending phase is saved with the last changes (spec 004/R6).
            if (accept) await boardSyncRef.current?.();
            let answered: SessionState;
            try {
              answered = await request<SessionState>('phase:respond', { accept });
            } catch (error) {
              if (!(error instanceof SocketError && error.code === 'INVALID_STATE')) throw error;
              // Another tab answered first, or the session ended: show the current state.
              answered = await request<SessionState>('session:join', { sessionId: id });
            }
            setView((current) => {
              if (current.kind !== 'ready') return current;
              // The first turn of the new phase can start before this acknowledgement.
              const fresh = keepShownItems(answered, current.state);
              return { kind: 'ready', state: { ...fresh, agentThinking: current.state.agentThinking || fresh.agentThinking } };
            });
          }}
        />
      )}
      {confirmingEnd && state.status === 'IN_PROGRESS' && (
        <EndSessionDialog
          connected={connected}
          onCancel={() => setConfirmingEnd(false)}
          onConfirm={async () => {
            const ended = await request<SessionState>('session:end');
            setConfirmingEnd(false);
            setView((current) => {
              if (current.kind !== 'ready') return current;
              const state = keepShownItems(ended, current.state);
              // `session:status` can arrive before this acknowledgement, for example COMPLETED
              // from a fast evaluation (spec 007). The acknowledgement must not undo it.
              return {
                kind: 'ready',
                state: current.state.status === 'IN_PROGRESS' ? state : { ...state, status: current.state.status },
              };
            });
          }}
        />
      )}
      {state.status === 'CREATED' ? (
        <Brief
          state={state}
          onBack={async () => {
            await api.deleteCreatedSession(state.id).catch(() => undefined);
            void navigate('/');
          }}
          onStart={async () => {
            const started = await request<SessionState>('session:start');
            // Events of the first turn can arrive before this acknowledgement: keep them.
            setView((current) => {
              if (current.kind !== 'ready') return { kind: 'ready', state: started };
              return {
                kind: 'ready',
                state: {
                  ...keepShownItems(started, current.state),
                  agentThinking: current.state.agentThinking || started.agentThinking,
                },
              };
            });
          }}
        />
      ) : state.status !== 'IN_PROGRESS' ? (
        <SessionResult state={state}>
          {boardPhase && (
            <BoardPanel
              key={boardPhase.id}
              phase={boardPhase}
              readOnly
              send={() => Promise.reject(new Error('The session ended'))}
              reload={() => Promise.resolve(undefined)}
            />
          )}
        </SessionResult>
      ) : (
        <main className="grid flex-1 gap-4 p-4 lg:grid-cols-[minmax(0,1fr)_380px]">
          <div className="flex min-w-0 flex-col gap-4">
            {boardPhase && (
              <BoardPanel
                // A new phase gets a new board component with its own version.
                key={boardPhase.id}
                phase={boardPhase}
                // While the connection is lost the board is read only (state 2.4).
                readOnly={!connected || state.status !== 'IN_PROGRESS' || boardPhase.status !== 'ACTIVE'}
                syncRef={boardSyncRef}
                send={(update: BoardUpdate) => request('board:update', update)}
                reload={async () => {
                  const fresh = await request<SessionState>('session:join', { sessionId: id });
                  setView((current) =>
                    current.kind === 'ready' ? { kind: 'ready', state: keepShownItems(fresh, current.state) } : current,
                  );
                  return fresh.phases.find((phase) => phase.id === boardPhase.id);
                }}
              />
            )}
            <RequirementsList requirements={state.requirements} phases={state.phases} startedAt={state.startedAt} />
          </div>
          {/* On a phone the board is read-only, so the conversation comes first (product.md, "Devices"). */}
          <div className="flex min-w-0 flex-col gap-4 max-md:order-first">
            {state.liveNotes && <LiveNotesPanel observations={state.observations} />}
            <Conversation
              state={state}
              connected={connected}
              disabled={!connected || state.agentThinking}
              voice={voice}
              onSend={async (text) => {
                showMessage(await request<MessageView>('message:send', { text }));
              }}
            />
          </div>
        </main>
      )}
    </div>
  );
}

interface SessionHeaderProps {
  state: SessionState;
  warned: boolean;
  canEnd: boolean;
  onEnd: () => void;
}

function SessionHeader({ state, warned, canEnd, onEnd }: SessionHeaderProps) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3 sm:px-6">
      <div className="min-w-0">
        <p className="truncate font-semibold">
          {state.task.number}. {state.task.title}
        </p>
        <p className="text-sm text-slate-600">
          {modeLabels[state.mode] ?? state.mode} · {levelLabels[state.level]} · język {languageLabels[state.language]}
        </p>
      </div>
      <ol className="flex flex-wrap items-center gap-2 text-sm" aria-label="Fazy">
        {state.phases.map((phase) => (
          <li
            key={phase.id}
            aria-current={phase.status === 'ACTIVE' ? 'step' : undefined}
            className={
              phase.status === 'ACTIVE'
                ? 'rounded-full bg-indigo-600 px-3 py-1 font-medium text-white'
                : phase.status === 'DONE'
                  ? 'rounded-full bg-indigo-50 px-3 py-1 text-indigo-800'
                  : 'rounded-full bg-slate-100 px-3 py-1 text-slate-600'
            }
          >
            {phase.status === 'DONE' && (
              <span aria-label="zakończona" className="mr-1">
                ✓
              </span>
            )}
            {phase.name}
          </li>
        ))}
      </ol>
      {state.status === 'IN_PROGRESS' && (
        <div className="flex items-center gap-4">
          <SessionClocks state={state} warned={warned} />
          <button
            type="button"
            disabled={!canEnd}
            onClick={onEnd}
            className="rounded-md border border-red-300 px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
          >
            Zakończ
          </button>
        </div>
      )}
    </header>
  );
}

interface BriefProps {
  state: SessionState;
  onBack: () => Promise<void>;
  onStart: () => Promise<void>;
}

/** State 1.1 "Zadanie przed startem · CREATED" (spec 003, "User interface"). */
function Brief({ state, onBack, onStart }: BriefProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = (action: () => Promise<void>) => {
    setBusy(true);
    setError('');
    action().catch(() => {
      setError('Coś poszło nie tak. Spróbuj ponownie.');
      setBusy(false);
    });
  };

  return (
    <main className="mx-auto w-full max-w-2xl flex-1 p-4 sm:p-6">
      <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <p className="text-sm font-medium text-indigo-700">Zadanie {state.task.number}.</p>
        <h1 className="mt-1 text-2xl font-bold">{state.task.title}</h1>
        <p className="mt-3 whitespace-pre-line text-slate-700">{state.task.text}</p>

        <h2 className="mt-6 text-sm font-semibold uppercase tracking-wide text-slate-500">Fazy</h2>
        <ol aria-label="Fazy i limity czasu" className="mt-2 divide-y divide-slate-100 rounded-md border border-slate-200">
          {state.phases.map((phase) => (
            <li key={phase.id} className="flex items-center justify-between px-3 py-2">
              <span>{phase.name}</span>
              <span className="text-sm text-slate-600">{minutes(phase.timeLimitSeconds)}</span>
            </li>
          ))}
        </ol>

        <p className="mt-4 rounded-md bg-slate-50 p-3 text-sm text-slate-700">
          Agent nigdy nie edytuje Twojej tablicy. Nowe wymagania pojawią się na liście obok tablicy.
        </p>
        <p className="mt-3 text-sm text-slate-700">
          Łączny czas: <strong>{minutes(state.totalSeconds)}</strong>. Zegar ruszy po kliknięciu „Zaczynamy”.
        </p>

        {error && (
          <p role="alert" className="mt-3 text-sm text-red-700">
            {error}
          </p>
        )}
        <div className="mt-6 flex justify-end gap-3">
          <button
            type="button"
            disabled={busy}
            onClick={() => run(onBack)}
            className="rounded-md border border-slate-300 px-4 py-2 font-medium hover:bg-slate-100 disabled:opacity-50"
          >
            Wróć
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => run(onStart)}
            className="rounded-md bg-indigo-600 px-4 py-2 font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            Zaczynamy
          </button>
        </div>
      </section>
    </main>
  );
}

interface StatusBannersProps {
  state: SessionState;
  warned: boolean;
  connected: boolean;
}

/** The lost connection (state 2.4) and the last 5 minutes (state 2.5). */
function StatusBanners({ state, warned, connected }: StatusBannersProps) {
  const { sessionSecondsLeft } = useSessionTime(state);
  return (
    <>
      {!connected && (
        <p role="alert" className="border-b border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800 sm:px-6">
          Utracono połączenie. Łączymy ponownie… Zegar sesji biegnie dalej.
        </p>
      )}
      {isWarning(sessionSecondsLeft, warned) && (
        <p role="alert" className="border-b border-orange-200 bg-orange-50 px-4 py-2 text-sm text-orange-800 sm:px-6">
          Ostatnie 5 minut sesji. Zadbaj o podsumowanie swojego rozwiązania.
        </p>
      )}
    </>
  );
}

/** Voice parts of the conversation (spec 006). */
interface VoiceControls {
  /** Agent audio plays now. */
  agentSpeaking: boolean;
  onToggle: (enabled: boolean) => Promise<void>;
  onRecordingChange: (active: boolean) => void;
  onSend: (recording: Recording) => Promise<void>;
}

interface ConversationProps {
  state: SessionState;
  /** False while the connection is lost (state 2.4). */
  connected: boolean;
  /** True while the agent thinks (state 2.5) or the connection is lost (state 2.4). */
  disabled: boolean;
  voice: VoiceControls;
  onSend: (text: string) => Promise<void>;
}

function Conversation({ state, connected, disabled, voice, onSend }: ConversationProps) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const listRef = useRef<HTMLOListElement | null>(null);

  // Scrolls only the message list. scrollIntoView would also scroll the page,
  // which on a phone hides the header (T22).
  useEffect(() => {
    const list = listRef.current;
    list?.scrollTo?.({ top: list.scrollHeight });
  }, [state.messages.length, state.agentThinking]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const value = text.trim();
    if (!value || sending || disabled) return;
    setSending(true);
    setError('');
    onSend(value)
      .then(() => setText(''))
      .catch(() => setError('Nie udało się wysłać wiadomości. Spróbuj ponownie.'))
      .finally(() => setSending(false));
  };

  return (
    <section
      aria-label="Rozmowa"
      className="flex max-h-[calc(100vh-7rem)] min-h-96 flex-col rounded-lg border border-slate-200 bg-white"
    >
      <div className="flex items-center justify-between border-b border-slate-200 px-4 py-2">
        <h2 className="font-semibold">Rozmowa</h2>
        <SpeakerSwitch
          enabled={state.voiceOutput}
          available={state.voiceAvailable && state.status === 'IN_PROGRESS' && connected}
          onToggle={voice.onToggle}
        />
      </div>
      <ol ref={listRef} className="flex-1 space-y-3 overflow-y-auto p-4">
        {state.messages.map((message) => (
          <li key={message.id} className={message.role === 'USER' ? 'flex justify-end' : 'flex justify-start'}>
            <div
              className={
                message.role === 'USER'
                  ? 'max-w-[85%] rounded-lg bg-indigo-600 px-3 py-2 text-white'
                  : 'max-w-[85%] rounded-lg bg-slate-100 px-3 py-2 text-slate-900'
              }
            >
              <span className="sr-only">{message.role === 'USER' ? 'Ty: ' : 'Agent: '}</span>
              <p className="whitespace-pre-line">{message.text}</p>
              {message.source === 'VOICE' && <p className="mt-1 text-xs opacity-80">z nagrania głosowego</p>}
            </div>
          </li>
        ))}
        {state.agentThinking && (
          <li className="flex items-center gap-2 text-sm text-slate-500" role="status">
            <span className="flex gap-1" aria-hidden="true">
              <span className="h-2 w-2 animate-bounce rounded-full bg-slate-400" />
              <span className="h-2 w-2 animate-bounce rounded-full bg-slate-400 [animation-delay:150ms]" />
              <span className="h-2 w-2 animate-bounce rounded-full bg-slate-400 [animation-delay:300ms]" />
            </span>
            Agent myśli…
          </li>
        )}
        {voice.agentSpeaking && (
          <li className="flex items-center gap-2 text-sm text-indigo-700" role="status">
            <span className="h-2 w-2 animate-pulse rounded-full bg-indigo-500" aria-hidden="true" />
            Agent mówi
          </li>
        )}
      </ol>
      <form onSubmit={submit} className="border-t border-slate-200 p-3">
        <label htmlFor="message" className="sr-only">
          Twoja odpowiedź
        </label>
        <textarea
          id="message"
          value={text}
          maxLength={MAX_MESSAGE_LENGTH}
          rows={3}
          placeholder="Napisz odpowiedź…"
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey) submit(event);
          }}
          className="w-full resize-none rounded-md border border-slate-300 px-3 py-2 focus:border-indigo-500 focus:outline-none"
        />
        {error && (
          <p role="alert" className="mt-1 text-sm text-red-700">
            {error}
          </p>
        )}
        <div className="mt-2 flex items-start justify-between gap-3">
          <TalkButton
            // A lost connection remounts the button, which drops a running recording.
            key={connected ? 'online' : 'offline'}
            available={state.voiceAvailable}
            blocked={state.status !== 'IN_PROGRESS' || state.agentThinking || voice.agentSpeaking}
            offline={!connected}
            onRecordingChange={voice.onRecordingChange}
            onSend={voice.onSend}
          />
          <button
            type="submit"
            disabled={!text.trim() || sending || disabled}
            className="rounded-md bg-indigo-600 px-4 py-2 font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            Wyślij
          </button>
        </div>
      </form>
    </section>
  );
}

function CenteredText({ text }: { text: string }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 p-4 text-slate-700">
      <p role="status">{text}</p>
    </main>
  );
}

/** Adds an item once: it can come both in an acknowledgement and in a server event. */
function withItem<T extends { id: string }>(items: T[], item: T): T[] {
  return items.some((existing) => existing.id === item.id) ? items : [...items, item];
}

function mergeItems<T extends { id: string }>(first: T[], second: T[]): T[] {
  return second.reduce(withItem, first);
}

/**
 * `phase:changed` (spec 005/R14): the new phase is active with its end time,
 * the active phase before it is done, and the proposal is gone.
 */
function withPhaseChange(state: SessionState, { phase, endsAt }: PhaseChange): SessionState {
  return {
    ...state,
    pendingPhaseProposal: null,
    phases: state.phases.map((candidate) => {
      if (candidate.id === phase.id) return { ...phase, endsAt };
      if (candidate.status === 'ACTIVE' && candidate.order < phase.order) {
        return { ...candidate, status: 'DONE', endedAt: phase.startedAt };
      }
      return candidate;
    }),
  };
}

/**
 * `session:status`: after the end (3.2 to 3.5) no phase is active any more,
 * so the header marks the last phase as done.
 */
function withStatus(state: SessionState, status: SessionStatus): SessionState {
  if (status === 'CREATED' || status === 'IN_PROGRESS') return { ...state, status };
  return {
    ...state,
    status,
    phases: state.phases.map((phase) => (phase.status === 'ACTIVE' ? { ...phase, status: 'DONE' } : phase)),
  };
}

/** A fresh state from an acknowledgement, with the messages, requirements and notes already shown. */
function keepShownItems(fresh: SessionState, shown: SessionState): SessionState {
  return {
    ...fresh,
    messages: mergeItems(fresh.messages, shown.messages),
    requirements: mergeItems(fresh.requirements, shown.requirements),
    observations: mergeItems(fresh.observations, shown.observations),
  };
}
