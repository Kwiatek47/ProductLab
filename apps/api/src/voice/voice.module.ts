import { Global, Logger, Module } from '@nestjs/common';
import { ElevenLabsSpeechToText, ElevenLabsTextToSpeech, type ElevenLabsConfig } from './elevenlabs-voice.client';
import { OfflineSpeechToText, OfflineTextToSpeech, SpeechToText, TextToSpeech } from './voice.clients';

export interface VoiceClients {
  speechToText: SpeechToText;
  textToSpeech: TextToSpeech;
}

/**
 * With ELEVENLABS_API_KEY the app uses ElevenLabs and needs the models and
 * both voices. Without the key (local development, CI) voice is off: the
 * offline clients reject and report `available: false`, and the app logs a
 * warning. Tests replace both providers with fakes.
 */
export function createVoiceClients(env: NodeJS.ProcessEnv = process.env): VoiceClients {
  if (!env.ELEVENLABS_API_KEY) {
    new Logger('VoiceModule').warn('ELEVENLABS_API_KEY is not set. Voice answers and the agent voice are off.');
    return { speechToText: new OfflineSpeechToText(), textToSpeech: new OfflineTextToSpeech() };
  }
  const required = (name: string): string => {
    const value = env[name];
    if (!value) throw new Error(`Environment variable ${name} is not set. See .env.example.`);
    return value;
  };
  const config: ElevenLabsConfig = {
    apiKey: env.ELEVENLABS_API_KEY,
    sttModel: required('ELEVENLABS_STT_MODEL'),
    ttsModel: required('ELEVENLABS_TTS_MODEL'),
    voices: { PL: required('ELEVENLABS_VOICE_PL'), EN: required('ELEVENLABS_VOICE_EN') },
  };
  return { speechToText: new ElevenLabsSpeechToText(config), textToSpeech: new ElevenLabsTextToSpeech(config) };
}

const VOICE_CLIENTS = Symbol('VOICE_CLIENTS');

/** The only module that knows ElevenLabs (rules/api.md). */
@Global()
@Module({
  providers: [
    { provide: VOICE_CLIENTS, useFactory: () => createVoiceClients() },
    { provide: SpeechToText, useFactory: (clients: VoiceClients) => clients.speechToText, inject: [VOICE_CLIENTS] },
    { provide: TextToSpeech, useFactory: (clients: VoiceClients) => clients.textToSpeech, inject: [VOICE_CLIENTS] },
  ],
  exports: [SpeechToText, TextToSpeech],
})
export class VoiceModule {}
