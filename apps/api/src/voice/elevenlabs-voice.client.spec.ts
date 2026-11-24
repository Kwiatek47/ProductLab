import { ElevenLabsSpeechToText, ElevenLabsTextToSpeech, type ElevenLabsConfig } from './elevenlabs-voice.client';

const config: ElevenLabsConfig = {
  apiKey: 'secret-key',
  sttModel: 'stt-model',
  ttsModel: 'tts-model',
  voices: { PL: 'voice-pl', EN: 'voice-en' },
};

function stubFetch(response: Response): jest.Mock {
  const fetch = jest.fn().mockResolvedValue(response);
  global.fetch = fetch;
  return fetch;
}

describe('ElevenLabs voice clients (fetch is stubbed, no real API call)', () => {
  const realFetch = global.fetch;

  afterEach(() => {
    global.fetch = realFetch;
  });

  describe('ElevenLabsSpeechToText', () => {
    it('sends the audio, the model and the language with the key, and returns the trimmed text', async () => {
      const fetch = stubFetch(Response.json({ text: '  Użyję cache.  ' }));
      const audio = Buffer.from('fake audio bytes');

      const text = await new ElevenLabsSpeechToText(config).transcribe(audio, 'audio/webm;codecs=opus', 'PL');

      expect(text).toBe('Użyję cache.');
      const [url, init] = fetch.mock.calls[0] as [string, RequestInit];
      expect(url).toBe('https://api.elevenlabs.io/v1/speech-to-text');
      expect(init.method).toBe('POST');
      expect((init.headers as Record<string, string>)['xi-api-key']).toBe('secret-key');
      const form = init.body as FormData;
      expect(form.get('model_id')).toBe('stt-model');
      expect(form.get('language_code')).toBe('pl');
      expect(form.get('tag_audio_events')).toBe('false');
      const file = form.get('file') as Blob;
      expect(file.type).toBe('audio/webm;codecs=opus');
      expect(Buffer.from(await file.arrayBuffer())).toEqual(audio);
    });

    it('asks for English when the session language is EN', async () => {
      const fetch = stubFetch(Response.json({ text: 'Hi' }));

      await new ElevenLabsSpeechToText(config).transcribe(Buffer.from('a'), 'audio/webm', 'EN');

      const form = (fetch.mock.calls[0] as [string, RequestInit])[1].body as FormData;
      expect(form.get('language_code')).toBe('en');
    });

    it('rejects on an HTTP error without the key in the message', async () => {
      stubFetch(new Response('{"detail":"bad"}', { status: 401 }));

      const error = (await new ElevenLabsSpeechToText(config)
        .transcribe(Buffer.from('a'), 'audio/webm', 'PL')
        .catch((reason: unknown) => reason)) as Error;

      expect(error.message).toContain('401');
      expect(error.message).not.toContain('secret-key');
    });

    it('returns an empty text when the answer has no text', async () => {
      stubFetch(Response.json({}));

      await expect(new ElevenLabsSpeechToText(config).transcribe(Buffer.from('a'), 'audio/webm', 'PL')).resolves.toBe(
        '',
      );
    });
  });

  describe('ElevenLabsTextToSpeech', () => {
    it('uses the voice of the session language and the model, and returns MP3 audio', async () => {
      const fetch = stubFetch(new Response(Buffer.from('mp3 bytes'), { status: 200 }));

      const result = await new ElevenLabsTextToSpeech(config).synthesize('Dlaczego cache?', 'PL');

      expect(result.mimeType).toBe('audio/mpeg');
      expect(result.audio.toString()).toBe('mp3 bytes');
      const [url, init] = fetch.mock.calls[0] as [string, RequestInit];
      expect(url).toBe('https://api.elevenlabs.io/v1/text-to-speech/voice-pl?output_format=mp3_44100_128');
      expect((init.headers as Record<string, string>)['xi-api-key']).toBe('secret-key');
      expect(JSON.parse(init.body as string)).toEqual({ text: 'Dlaczego cache?', model_id: 'tts-model' });
    });

    it('uses the English voice for an EN session', async () => {
      const fetch = stubFetch(new Response(Buffer.from('x'), { status: 200 }));

      await new ElevenLabsTextToSpeech(config).synthesize('Why?', 'EN');

      expect((fetch.mock.calls[0] as [string])[0]).toContain('/text-to-speech/voice-en?');
    });

    it('rejects on an HTTP error without the key in the message', async () => {
      stubFetch(new Response('quota', { status: 429 }));

      const error = (await new ElevenLabsTextToSpeech(config)
        .synthesize('Hi', 'PL')
        .catch((reason: unknown) => reason)) as Error;

      expect(error.message).toContain('429');
      expect(error.message).not.toContain('secret-key');
    });
  });
});
