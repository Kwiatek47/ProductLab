import { createLlmClient, OfflineLlmClient } from './llm.module';
import { OpenAiLlmClient } from './openai-llm.client';

describe('createLlmClient', () => {
  it('uses OpenAI when the key and the model are set', () => {
    const client = createLlmClient({ OPENAI_API_KEY: 'k', OPENAI_INTERVIEWER_MODEL: 'm' });

    expect(client).toBeInstanceOf(OpenAiLlmClient);
  });

  it('fails at start when the key is set and the model is empty', () => {
    expect(() => createLlmClient({ OPENAI_API_KEY: 'k', OPENAI_INTERVIEWER_MODEL: '' })).toThrow(
      'OPENAI_INTERVIEWER_MODEL',
    );
  });

  it('uses the offline client without a key, so the app starts without OpenAI', async () => {
    const client = createLlmClient({});

    expect(client).toBeInstanceOf(OfflineLlmClient);
    const answer = JSON.parse(
      await client.complete({ purpose: 'interviewer', language: 'PL', messages: [], schemaName: 'x', schema: {} }),
    ) as { say: string };
    expect(answer.say).toContain('Tryb offline');
  });

  it('asks the offline question in the language of the request (spec 005, A17)', async () => {
    const client = createLlmClient({});

    const answer = JSON.parse(
      await client.complete({ purpose: 'interviewer', language: 'EN', messages: [], schemaName: 'x', schema: {} }),
    ) as { say: string };
    expect(answer.say).toBe(
      'Offline mode: there is no OpenAI key. Please describe which components you will start with and why.',
    );
  });
});
