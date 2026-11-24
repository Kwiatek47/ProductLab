import { buildEvaluatorRequest, EvaluationInput, parseEvaluatorAnswer, expectedCriteria } from '../evaluation/evaluator';
import { createLlmClient, OfflineLlmClient } from './llm.module';
import { OpenAiLlmClient } from './openai-llm.client';

describe('createLlmClient', () => {
  it('uses OpenAI when the key and the models are set', () => {
    const client = createLlmClient({ OPENAI_API_KEY: 'k', OPENAI_INTERVIEWER_MODEL: 'm', OPENAI_EVALUATOR_MODEL: 'e' });

    expect(client).toBeInstanceOf(OpenAiLlmClient);
  });

  it('fails at start when the key is set and the model is empty', () => {
    expect(() => createLlmClient({ OPENAI_API_KEY: 'k', OPENAI_INTERVIEWER_MODEL: '', OPENAI_EVALUATOR_MODEL: 'e' })).toThrow(
      'OPENAI_INTERVIEWER_MODEL',
    );
  });

  it('fails at start when the key is set and the evaluator model is empty', () => {
    expect(() => createLlmClient({ OPENAI_API_KEY: 'k', OPENAI_INTERVIEWER_MODEL: 'm' })).toThrow('OPENAI_EVALUATOR_MODEL');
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

  describe('offline evaluator (no key)', () => {
    const input: EvaluationInput = {
      sessionId: 's',
      language: 'EN',
      level: 'MID',
      task: { title: 'T', text: 'Text', expectedTopics: [] },
      requirements: [],
      phases: [{ key: 'system_design', board: { nodes: [], edges: [] }, messages: [] }],
    };

    it('gives a valid fixed result, score 3 on every criterion, marked as offline in the session language', async () => {
      const raw = await createLlmClient({}).complete(buildEvaluatorRequest(input));
      const answer = parseEvaluatorAnswer(raw, expectedCriteria(input));

      expect(answer?.criteria.map((criterion) => criterion.score)).toEqual([3, 3, 3]);
      expect(answer?.criteria[0]?.justification).toContain('Offline mode');
      expect(answer?.strengths).toHaveLength(3);
      expect(answer?.improvements).toHaveLength(3);
    });

    it('writes the offline result in Polish for a Polish session', async () => {
      const raw = await createLlmClient({}).complete(buildEvaluatorRequest({ ...input, language: 'PL' }));

      expect(parseEvaluatorAnswer(raw, expectedCriteria(input))?.criteria[0]?.justification).toContain('Tryb offline');
    });
  });
});
