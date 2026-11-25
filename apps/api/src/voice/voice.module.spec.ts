import { ElevenLabsSpeechToText, ElevenLabsTextToSpeech } from './elevenlabs-voice.client';
import { OfflineSpeechToText, OfflineTextToSpeech, VoiceUnavailableError } from './voice.clients';
import { createVoiceClients } from './voice.module';

const fullEnv = {
  ELEVENLABS_API_KEY: 'k',
  ELEVENLABS_STT_MODEL: 'stt',
  ELEVENLABS_TTS_MODEL: 'tts',
  ELEVENLABS_VOICE_PL: 'pl',
  ELEVENLABS_VOICE_EN: 'en',
};

describe('createVoiceClients', () => {
  it('uses ElevenLabs when the key, the models and the voices are set', () => {
    const clients = createVoiceClients(fullEnv);

    expect(clients.speechToText).toBeInstanceOf(ElevenLabsSpeechToText);
    expect(clients.textToSpeech).toBeInstanceOf(ElevenLabsTextToSpeech);
    expect(clients.speechToText.available).toBe(true);
  });

  it.each(['ELEVENLABS_STT_MODEL', 'ELEVENLABS_TTS_MODEL', 'ELEVENLABS_VOICE_PL', 'ELEVENLABS_VOICE_EN'])(
    'fails at start when the key is set and %s is empty',
    (name) => {
      expect(() => createVoiceClients({ ...fullEnv, [name]: '' })).toThrow(name);
    },
  );

  it('uses offline clients without a key, so the app starts without ElevenLabs', async () => {
    const clients = createVoiceClients({});

    expect(clients.speechToText).toBeInstanceOf(OfflineSpeechToText);
    expect(clients.textToSpeech).toBeInstanceOf(OfflineTextToSpeech);
    expect(clients.speechToText.available).toBe(false);
    expect(clients.textToSpeech.available).toBe(false);
    await expect(clients.speechToText.transcribe(Buffer.from('a'), 'audio/webm', 'PL')).rejects.toBeInstanceOf(
      VoiceUnavailableError,
    );
    await expect(clients.textToSpeech.synthesize('Hi', 'PL')).rejects.toBeInstanceOf(VoiceUnavailableError);
  });
});
