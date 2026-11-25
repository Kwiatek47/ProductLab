import type { Language } from '../generated/prisma/client';
import { SpeechToText, SynthesizedAudio, TextToSpeech } from './voice.clients';

/** What the fake answers to one call: text, an error, or a promise the test resolves later. */
export type FakeTranscript = string | Error | Promise<string>;

/**
 * SpeechToText without a network. It records every call. Tests queue answers
 * with `reply()`. Without a queued answer it returns `defaultText`.
 */
export class FakeSpeechToText extends SpeechToText {
  readonly available = true;
  readonly calls: { audio: Buffer; mimeType: string; language: Language }[] = [];
  private readonly queued: FakeTranscript[] = [];

  constructor(private readonly defaultText = 'Fake transcript') {
    super();
  }

  reply(...answers: FakeTranscript[]): void {
    this.queued.push(...answers);
  }

  transcribe(audio: Buffer, mimeType: string, language: Language): Promise<string> {
    this.calls.push({ audio, mimeType, language });
    const next = this.queued.shift() ?? this.defaultText;
    if (next instanceof Error) return Promise.reject(next);
    return Promise.resolve(next);
  }
}

/**
 * TextToSpeech without a network. It records every text. The audio is the
 * bytes of `audio:<text>`. Tests make the next calls fail with `fail()`.
 */
export class FakeTextToSpeech extends TextToSpeech {
  readonly available = true;
  readonly calls: { text: string; language: Language }[] = [];
  private failures = 0;
  private held: Promise<void> | undefined;

  /** The next `count` calls reject. */
  fail(count = 1): void {
    this.failures += count;
  }

  /** The next call waits until the returned function runs. */
  hold(): () => void {
    let release: () => void = () => undefined;
    this.held = new Promise<void>((resolve) => {
      release = resolve;
    });
    return release;
  }

  async synthesize(text: string, language: Language): Promise<SynthesizedAudio> {
    this.calls.push({ text, language });
    const held = this.held;
    this.held = undefined;
    if (held) await held;
    if (this.failures > 0) {
      this.failures -= 1;
      throw new Error('Fake text to speech failed');
    }
    return { audio: Buffer.from(`audio:${text}`), mimeType: 'audio/mpeg' };
  }
}
