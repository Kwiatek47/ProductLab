import type { Language } from '../generated/prisma/client';
import { SpeechToText, SynthesizedAudio, TextToSpeech } from './voice.clients';

export interface ElevenLabsConfig {
  apiKey: string;
  /** ELEVENLABS_STT_MODEL. The chosen model is in the architecture.md decision log. */
  sttModel: string;
  /** ELEVENLABS_TTS_MODEL. */
  ttsModel: string;
  /** ELEVENLABS_VOICE_PL and ELEVENLABS_VOICE_EN: the voice id for each conversation language. */
  voices: Record<Language, string>;
}

const baseUrl = 'https://api.elevenlabs.io/v1';
/** One voice step must stay fast: the whole answer has 8 seconds (NFR3). */
const timeoutMilliseconds = 15_000;
const ttsOutputFormat = 'mp3_44100_128';
const languageCodes: Record<Language, string> = { PL: 'pl', EN: 'en' };

/**
 * The only code that knows ElevenLabs speech to text. Plain fetch, no SDK.
 * Never logs the key or the audio.
 */
export class ElevenLabsSpeechToText extends SpeechToText {
  readonly available = true;

  constructor(private readonly config: ElevenLabsConfig) {
    super();
  }

  async transcribe(audio: Buffer, mimeType: string, language: Language, signal?: AbortSignal): Promise<string> {
    const form = new FormData();
    form.append('model_id', this.config.sttModel);
    form.append('language_code', languageCodes[language]);
    // Without this the text may contain tags such as "(laughter)".
    form.append('tag_audio_events', 'false');
    form.append('file', new Blob([new Uint8Array(audio)], { type: mimeType }), 'recording');
    const response = await fetch(`${baseUrl}/speech-to-text`, {
      method: 'POST',
      headers: { 'xi-api-key': this.config.apiKey },
      body: form,
      signal: withTimeout(signal),
    });
    if (!response.ok) throw new Error(`ElevenLabs speech to text answered HTTP ${response.status}`);
    const body = (await response.json()) as { text?: unknown };
    return typeof body.text === 'string' ? body.text.trim() : '';
  }
}

/** The only code that knows ElevenLabs text to speech. Plain fetch, no SDK. */
export class ElevenLabsTextToSpeech extends TextToSpeech {
  readonly available = true;

  constructor(private readonly config: ElevenLabsConfig) {
    super();
  }

  async synthesize(text: string, language: Language, signal?: AbortSignal): Promise<SynthesizedAudio> {
    const voice = encodeURIComponent(this.config.voices[language]);
    const response = await fetch(`${baseUrl}/text-to-speech/${voice}?output_format=${ttsOutputFormat}`, {
      method: 'POST',
      headers: { 'xi-api-key': this.config.apiKey, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
      body: JSON.stringify({ text, model_id: this.config.ttsModel }),
      signal: withTimeout(signal),
    });
    if (!response.ok) throw new Error(`ElevenLabs text to speech answered HTTP ${response.status}`);
    return { audio: Buffer.from(await response.arrayBuffer()), mimeType: 'audio/mpeg' };
  }
}

function withTimeout(signal?: AbortSignal): AbortSignal {
  const timeout = AbortSignal.timeout(timeoutMilliseconds);
  return signal ? AbortSignal.any([signal, timeout]) : timeout;
}
