import type { Language } from '../generated/prisma/client';

/** Audio made by text to speech. */
export interface SynthesizedAudio {
  audio: Buffer;
  mimeType: string;
}

/**
 * Speech to text (architecture.md, "Scaling path"). Only the ElevenLabs
 * implementation knows the provider. Tests use FakeSpeechToText.
 * Implementations never store or log the audio (spec 006/R6).
 */
export abstract class SpeechToText {
  /** False when the server has no voice provider configured. */
  abstract readonly available: boolean;
  /** Returns the recognised text, trimmed. It may be empty. Rejects on a provider error. */
  abstract transcribe(audio: Buffer, mimeType: string, language: Language, signal?: AbortSignal): Promise<string>;
}

/** Text to speech (architecture.md, "Scaling path"). Tests use FakeTextToSpeech. */
export abstract class TextToSpeech {
  /** False when the server has no voice provider configured. */
  abstract readonly available: boolean;
  /** Rejects on a provider error. */
  abstract synthesize(text: string, language: Language, signal?: AbortSignal): Promise<SynthesizedAudio>;
}

/** Thrown by the offline clients: the server has no ElevenLabs key. */
export class VoiceUnavailableError extends Error {
  constructor() {
    super('Voice is not configured on the server');
  }
}

/** Speech to text without a provider. Used only when ELEVENLABS_API_KEY is not set. */
export class OfflineSpeechToText extends SpeechToText {
  readonly available = false;

  transcribe(): Promise<string> {
    return Promise.reject(new VoiceUnavailableError());
  }
}

/** Text to speech without a provider. Used only when ELEVENLABS_API_KEY is not set. */
export class OfflineTextToSpeech extends TextToSpeech {
  readonly available = false;

  synthesize(): Promise<SynthesizedAudio> {
    return Promise.reject(new VoiceUnavailableError());
  }
}
