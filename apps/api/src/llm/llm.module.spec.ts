import { FakeLlmClient } from './fake-llm.client';
import { createLlmClient } from './llm.module';
import { OpenAiLlmClient } from './openai-llm.client';

describe('createLlmClient', () => {
  it('uses OpenAI when the key and the model are set', () => {
    const client = createLlmClient({ OPENAI_API_KEY: 'k', OPENAI_INTERVIEWER_MODEL: 'm' });

    expect(client).toBeInstanceOf(OpenAiLlmClient);
  });

  it('uses the offline fake without a key, so the app starts without OpenAI', async () => {
    const client = createLlmClient({});

    expect(client).toBeInstanceOf(FakeLlmClient);
    const answer = JSON.parse(
      await client.complete({ purpose: 'interviewer', messages: [], schemaName: 'x', schema: {} }),
    ) as { say: string };
    expect(answer.say).toContain('Tryb offline');
  });
});
