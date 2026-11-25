import { Logger } from '@nestjs/common';
import { LlmRequest } from './llm.client';
import { OpenAiLlmClient } from './openai-llm.client';

const request: LlmRequest = {
  purpose: 'interviewer',
  language: 'PL',
  messages: [
    { role: 'system', content: 'You are an interviewer.' },
    { role: 'user', content: 'Hint' },
  ],
  schemaName: 'interviewer_answer',
  schema: { type: 'object' },
};

function stubFetch(status: number, body: unknown): jest.Mock {
  const fetch = jest.fn().mockResolvedValue(new Response(JSON.stringify(body), { status }));
  global.fetch = fetch;
  return fetch;
}

describe('OpenAiLlmClient (fetch is stubbed, no real API call)', () => {
  const realFetch = global.fetch;

  afterEach(() => {
    global.fetch = realFetch;
  });

  it('sends the model, the key, the messages and the JSON schema, and returns the answer text', async () => {
    const fetch = stubFetch(200, { choices: [{ message: { content: '{"say":"Hi"}' } }] });
    const client = new OpenAiLlmClient({ apiKey: 'test-key', interviewerModel: 'test-model', evaluatorModel: 'eval-model' });

    const answer = await client.complete(request);

    expect(answer).toBe('{"say":"Hi"}');
    const [url, init] = fetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.openai.com/v1/chat/completions');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer test-key');
    expect(JSON.parse(init.body as string)).toEqual({
      model: 'test-model',
      messages: request.messages,
      response_format: {
        type: 'json_schema',
        json_schema: { name: 'interviewer_answer', schema: { type: 'object' }, strict: true },
      },
    });
  });

  it('uses the evaluator model for an evaluator request (spec 007/R2)', async () => {
    const fetch = stubFetch(200, { choices: [{ message: { content: '{}' } }] });
    const client = new OpenAiLlmClient({ apiKey: 'test-key', interviewerModel: 'test-model', evaluatorModel: 'eval-model' });

    await client.complete({ ...request, purpose: 'evaluator', schemaName: 'session_evaluation' });

    const [, init] = fetch.mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(init.body as string)).toMatchObject({ model: 'eval-model' });
  });

  it('rejects on an HTTP error without the key in the message', async () => {
    stubFetch(429, { error: { message: 'Rate limit' } });
    const client = new OpenAiLlmClient({ apiKey: 'secret-key', interviewerModel: 'test-model', evaluatorModel: 'eval-model' });

    const error = (await client.complete(request).catch((reason: unknown) => reason)) as Error;

    expect(error.message).toContain('429');
    expect(error.message).not.toContain('secret-key');
  });

  it('rejects when the answer has no content, for example a refusal', async () => {
    stubFetch(200, { choices: [{ message: { content: null, refusal: 'No' } }] });
    const client = new OpenAiLlmClient({ apiKey: 'test-key', interviewerModel: 'test-model', evaluatorModel: 'eval-model' });

    await expect(client.complete(request)).rejects.toThrow('no content');
  });

  it('logs the model, the time and the token usage of each call, without the key (T24 cost check)', async () => {
    stubFetch(200, {
      choices: [{ message: { content: '{}' } }],
      usage: { prompt_tokens: 1200, completion_tokens: 80, prompt_tokens_details: { cached_tokens: 1024 } },
    });
    const log = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    const client = new OpenAiLlmClient({ apiKey: 'secret-key', interviewerModel: 'test-model', evaluatorModel: 'eval-model' });

    await client.complete(request);

    expect(log).toHaveBeenCalledTimes(1);
    const line = String(log.mock.calls[0]?.[0]);
    expect(line).toMatch(/^llm_call purpose=interviewer model=test-model ms=\d+ prompt_tokens=1200 cached_tokens=1024 completion_tokens=80$/);
    expect(line).not.toContain('secret-key');
    log.mockRestore();
  });

  it('names the OpenAI error code on an HTTP error, so a wrong model name is easy to find', async () => {
    stubFetch(404, { error: { code: 'model_not_found', message: 'The model does not exist' } });
    const client = new OpenAiLlmClient({ apiKey: 'secret-key', interviewerModel: 'test-model', evaluatorModel: 'eval-model' });

    const error = (await client.complete(request).catch((reason: unknown) => reason)) as Error;

    expect(error.message).toBe('OpenAI answered HTTP 404 (model_not_found)');
  });

  it('does not copy the OpenAI error message, because it can show a part of the key', async () => {
    stubFetch(401, { error: { code: 'invalid_api_key', message: 'Incorrect API key provided: secr****-key' } });
    const client = new OpenAiLlmClient({ apiKey: 'secret-key', interviewerModel: 'test-model', evaluatorModel: 'eval-model' });

    const error = (await client.complete(request).catch((reason: unknown) => reason)) as Error;

    expect(error.message).toBe('OpenAI answered HTTP 401 (invalid_api_key)');
  });
});
