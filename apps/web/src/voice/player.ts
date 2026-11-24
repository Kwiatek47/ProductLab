/** One audio that plays. */
export interface Playback {
  /** Resolves when the audio ended, failed or was stopped. Never rejects. */
  finished: Promise<void>;
  stop(): void;
}

/**
 * Plays agent audio from memory (spec 006/R3). Nothing is stored. If the
 * browser blocks playback, the text answer stays and the playback just ends.
 * Tests replace this module.
 */
export function playAudio(audio: ArrayBuffer, mimeType: string): Playback {
  const url = URL.createObjectURL(new Blob([audio], { type: mimeType }));
  const element = new Audio(url);
  let done!: () => void;
  const finished = new Promise<void>((resolve) => {
    done = () => {
      URL.revokeObjectURL(url);
      resolve();
    };
  });
  element.addEventListener('ended', () => done(), { once: true });
  element.addEventListener('error', () => done(), { once: true });
  element.play().catch(() => done());
  return {
    finished,
    stop(): void {
      element.pause();
      done();
    },
  };
}
