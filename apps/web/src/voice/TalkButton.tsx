import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { SocketError } from '../session-socket';
import { MAX_RECORDING_MS, MicrophoneError, startRecording, type Recording, type VoiceRecorder } from './recorder';

type Phase = 'idle' | 'starting' | 'recording' | 'sending';

interface TalkButtonProps {
  /** False when the server has no voice provider. */
  available: boolean;
  /** True while the agent thinks or speaks: the user cannot interrupt it (spec 006/R4). */
  blocked: boolean;
  /** True while the connection is lost. Remount the button when it changes: that drops a running recording. */
  offline: boolean;
  /** Tells the server that a recording started or was dropped (spec 006/R5). */
  onRecordingChange: (active: boolean) => void;
  /** Sends the recording (`voice:send`). Rejects with SocketError. */
  onSend: (recording: Recording) => Promise<void>;
}

const texts = {
  hold: 'Przytrzymaj „Mów”, aby nagrać odpowiedź.',
  denied:
    'Brak dostępu do mikrofonu. Zezwól na mikrofon w ustawieniach strony w przeglądarce (ikona obok adresu) i spróbuj ponownie. Możesz też pisać.',
  noMicrophone: 'Nie znaleziono mikrofonu. Możesz pisać odpowiedź.',
  voiceFailed: 'Nie udało się rozpoznać nagrania. Spróbuj ponownie albo napisz odpowiedź.',
  agentBusy: 'Agent jeszcze odpowiada. Poczekaj i spróbuj ponownie.',
  sendFailed: 'Nie udało się wysłać nagrania. Spróbuj ponownie albo napisz odpowiedź.',
  unavailable: 'Odpowiedź głosem jest niedostępna na tym serwerze. Napisz odpowiedź.',
};

const isTalkKey = (key: string) => key === ' ' || key === 'Enter';

/**
 * "Mów", artboard "2.2 Odpowiedź głosem" (spec 006/R1). Hold it with the
 * mouse, a finger, or Space or Enter while it has focus. Releasing it sends
 * the recording. A recording stops and is sent at 60 seconds.
 */
export function TalkButton({ available, blocked, offline, onRecordingChange, onSend }: TalkButtonProps) {
  const [phase, setPhase] = useState<Phase>('idle');
  const [notice, setNotice] = useState('');
  const phaseRef = useRef<Phase>('idle');
  const recorderRef = useRef<VoiceRecorder | null>(null);
  const releasedEarlyRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const mountedRef = useRef(true);
  const callbacks = useRef({ onRecordingChange, onSend });
  useEffect(() => {
    callbacks.current = { onRecordingChange, onSend };
  });

  const moveTo = (next: Phase) => {
    phaseRef.current = next;
    if (mountedRef.current) setPhase(next);
  };

  // Leaving the page drops a running recording.
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearTimeout(timerRef.current);
      if (recorderRef.current) {
        recorderRef.current.cancel();
        recorderRef.current = null;
        callbacks.current.onRecordingChange(false);
      }
    };
  }, []);

  const release = () => {
    if (phaseRef.current === 'starting') {
      releasedEarlyRef.current = true;
      return;
    }
    const recorder = recorderRef.current;
    if (phaseRef.current !== 'recording' || !recorder) return;
    clearTimeout(timerRef.current);
    recorderRef.current = null;
    moveTo('sending');
    recorder
      .stop()
      .then((recording) => callbacks.current.onSend(recording))
      .then(() => setNotice(''))
      .catch((error: unknown) => {
        // The server may not have got the recording, so it must hear that the recording ended.
        callbacks.current.onRecordingChange(false);
        if (!(error instanceof SocketError)) setNotice(texts.sendFailed);
        else if (error.code === 'VOICE_FAILED') setNotice(texts.voiceFailed);
        else if (error.code === 'INVALID_STATE') setNotice(texts.agentBusy);
        else setNotice(texts.sendFailed);
      })
      .finally(() => moveTo('idle'));
  };

  const press = () => {
    if (phaseRef.current !== 'idle' || !available || blocked || offline) return;
    releasedEarlyRef.current = false;
    setNotice('');
    moveTo('starting');
    startRecording()
      .then((recorder) => {
        if (releasedEarlyRef.current || !mountedRef.current) {
          recorder.cancel();
          moveTo('idle');
          setNotice(texts.hold);
          return;
        }
        recorderRef.current = recorder;
        moveTo('recording');
        callbacks.current.onRecordingChange(true);
        timerRef.current = setTimeout(release, MAX_RECORDING_MS);
      })
      .catch((error: unknown) => {
        moveTo('idle');
        setNotice(error instanceof MicrophoneError && !error.denied ? texts.noMicrophone : texts.denied);
      });
  };

  const onPointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    // Keeps pointerup on the button even when the finger slides off it.
    event.currentTarget.setPointerCapture?.(event.pointerId);
    press();
  };
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (!isTalkKey(event.key)) return;
    event.preventDefault();
    if (!event.repeat) press();
  };
  const onKeyUp = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (!isTalkKey(event.key)) return;
    event.preventDefault();
    release();
  };

  const recording = phase === 'recording';
  // Never disable the button during a recording: a disabled button gets no pointerup.
  const disabled = !available || offline || phase === 'sending' || (phase === 'idle' && blocked);
  const status = recording ? 'Nagrywanie… Puść „Mów”, aby wysłać.' : phase === 'sending' ? 'Rozpoznaję nagranie…' : '';

  return (
    <div className="min-w-0 flex-1">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          aria-pressed={recording}
          disabled={disabled}
          onPointerDown={onPointerDown}
          onPointerUp={release}
          onPointerCancel={release}
          onKeyDown={onKeyDown}
          onKeyUp={onKeyUp}
          onBlur={release}
          onContextMenu={(event) => event.preventDefault()}
          className={
            recording
              ? 'relative flex touch-none select-none items-center gap-2 rounded-full bg-red-600 px-4 py-2 font-medium text-white'
              : 'relative flex touch-none select-none items-center gap-2 rounded-full border border-indigo-600 px-4 py-2 font-medium text-indigo-700 hover:bg-indigo-50 disabled:border-slate-300 disabled:text-slate-400 disabled:hover:bg-transparent'
          }
        >
          {recording && (
            <span className="relative flex h-3 w-3" aria-hidden="true">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white opacity-75" />
              <span className="relative inline-flex h-3 w-3 rounded-full bg-white" />
            </span>
          )}
          {!recording && <MicrophoneIcon />}
          Mów
        </button>
        {status && (
          <span role="status" className="text-sm text-slate-600">
            {status}
          </span>
        )}
      </div>
      {!available && <p className="mt-1 text-sm text-slate-600">{texts.unavailable}</p>}
      {available && notice && (
        <p role="alert" className="mt-1 text-sm text-red-700">
          {notice}
        </p>
      )}
      <p className="mt-1 text-xs text-slate-500">Nie przerwiesz agenta, gdy mówi. Nagrań nie zapisujemy, tylko tekst.</p>
    </div>
  );
}

function MicrophoneIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0M12 18v3" strokeLinecap="round" />
    </svg>
  );
}
