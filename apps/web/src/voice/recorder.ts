/** A finished recording, ready for `voice:send` (spec 006/R1). */
export interface Recording {
  audio: ArrayBuffer;
  mimeType: string;
  durationMs: number;
}

/** A running recording. */
export interface VoiceRecorder {
  /** Stops the recording and returns it. The microphone is released. */
  stop(): Promise<Recording>;
  /** Stops without a result. The microphone is released. */
  cancel(): void;
}

/** The microphone cannot be used. `denied` is true when the user or the browser refused the permission. */
export class MicrophoneError extends Error {
  constructor(readonly denied: boolean) {
    super(denied ? 'Microphone permission denied' : 'Microphone not available');
  }
}

/** A recording lasts at most 60 seconds (spec 006/R1). */
export const MAX_RECORDING_MS = 60_000;

/** Types the server accepts (docs/api.md, "Voice"), in order of preference. */
const preferredTypes = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/webm', 'audio/mp4'];
/** Speech needs little: 60 seconds stay far below the 2 MB limit. */
const audioBitsPerSecond = 32_000;

/**
 * Starts recording from the microphone. The browser asks for the permission
 * on the first call. The audio stays in memory only and is never written to
 * browser storage (spec 006/R6). Tests replace this module.
 */
export async function startRecording(): Promise<VoiceRecorder> {
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
    throw new MicrophoneError(false);
  }
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (error) {
    const denied = error instanceof DOMException && (error.name === 'NotAllowedError' || error.name === 'SecurityError');
    throw new MicrophoneError(denied);
  }
  const release = () => stream.getTracks().forEach((track) => track.stop());
  const mimeType = preferredTypes.find((type) => MediaRecorder.isTypeSupported(type));
  const chunks: Blob[] = [];
  let recorder: MediaRecorder;
  try {
    recorder = new MediaRecorder(stream, { mimeType, audioBitsPerSecond });
    recorder.addEventListener('dataavailable', (event) => {
      if (event.data.size > 0) chunks.push(event.data);
    });
    recorder.start();
  } catch {
    // The browser cannot record this stream. Release the microphone.
    release();
    throw new MicrophoneError(false);
  }
  const startedAt = performance.now();

  return {
    stop(): Promise<Recording> {
      return new Promise((resolve, reject) => {
        recorder.addEventListener(
          'stop',
          () => {
            release();
            const type = recorder.mimeType || mimeType || 'audio/webm';
            const durationMs = Math.max(1, Math.min(Math.round(performance.now() - startedAt), MAX_RECORDING_MS));
            new Blob(chunks, { type })
              .arrayBuffer()
              .then((audio) => resolve({ audio, mimeType: type, durationMs }))
              .catch(reject);
          },
          { once: true },
        );
        recorder.stop();
      });
    },
    cancel(): void {
      if (recorder.state !== 'inactive') recorder.stop();
      release();
    },
  };
}
