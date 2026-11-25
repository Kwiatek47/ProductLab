import { FakeLlmClient, interviewerReply } from '../llm/fake-llm.client';
import { LlmRequest } from '../llm/llm.client';
import { Logger } from '@nestjs/common';
import { FALLBACK_SENTENCES, Interviewer, INTERVIEWER_ANSWER_SCHEMA } from './interviewer';

const request: LlmRequest = { purpose: 'interviewer', language: 'PL', messages: [], schemaName: 'interviewer_answer', schema: {} };

describe('Interviewer', () => {
  it('returns a valid answer after one call', async () => {
    const llm = new FakeLlmClient();
    llm.reply(
      JSON.stringify({
        say: 'Jakie komponenty widzisz?',
        notes: [{ criterion: 'scaling', sentiment: 'POSITIVE', text: 'Dobry pomysł z cache.' }],
        coveredTopics: ['cache'],
        requestPhaseChange: false,
      }),
    );

    const result = await new Interviewer(llm).ask(request, { language: 'PL', requireSay: true });

    expect(result).toEqual({
      fallback: false,
      answer: {
        say: 'Jakie komponenty widzisz?',
        notes: [{ criterion: 'scaling', sentiment: 'POSITIVE', text: 'Dobry pomysł z cache.' }],
        coveredTopics: ['cache'],
        requestPhaseChange: false,
      },
    });
    expect(llm.requests).toHaveLength(1);
  });

  it('retries once after an answer that breaks the schema, and returns the second answer', async () => {
    const llm = new FakeLlmClient();
    llm.reply('{"say": 42}', interviewerReply('Second try'));

    const result = await new Interviewer(llm).ask(request, { language: 'PL', requireSay: true });

    expect(result).toEqual({ fallback: false, answer: expect.objectContaining({ say: 'Second try' }) as unknown });
    expect(llm.requests).toHaveLength(2);
  });

  it.each([
    ['PL', FALLBACK_SENTENCES.PL],
    ['EN', FALLBACK_SENTENCES.EN],
  ] as const)('returns the fallback sentence in %s after two invalid answers, with no third call', async (language, sentence) => {
    const llm = new FakeLlmClient();
    llm.reply('not json', '{"say":"x","notes":[],"coveredTopics":[]}');

    const result = await new Interviewer(llm).ask(request, { language, requireSay: true });

    expect(result).toEqual({
      fallback: true,
      answer: { say: sentence, notes: [], coveredTopics: [], requestPhaseChange: false },
    });
    expect(llm.requests).toHaveLength(2);
  });

  it('treats an API error like an invalid answer', async () => {
    const llm = new FakeLlmClient();
    llm.reply(new Error('timeout'), interviewerReply('After the error'));

    const result = await new Interviewer(llm).ask(request, { language: 'EN', requireSay: true });

    expect(result?.answer.say).toBe('After the error');
  });

  it('sends a schema without maxLength, which OpenAI strict mode does not accept', () => {
    expect(JSON.stringify(INTERVIEWER_ANSWER_SCHEMA)).not.toContain('maxLength');
  });

  it('logs why a call failed, without the request', async () => {
    const llm = new FakeLlmClient();
    llm.reply(new Error('OpenAI answered HTTP 401'), interviewerReply('OK'));
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);

    await new Interviewer(llm).ask(request, { language: 'EN', requireSay: true });

    expect(warn).toHaveBeenCalledWith(expect.stringContaining('OpenAI answered HTTP 401'));
    warn.mockRestore();
  });

  it('treats an empty say as invalid when the turn must answer the user', async () => {
    const llm = new FakeLlmClient();
    llm.reply(interviewerReply(''), interviewerReply('Now with text'));

    const result = await new Interviewer(llm).ask(request, { language: 'EN', requireSay: true });

    expect(result?.answer.say).toBe('Now with text');
  });

  it('accepts an empty say when the turn may stay silent', async () => {
    const llm = new FakeLlmClient();
    llm.reply(interviewerReply(''));

    const result = await new Interviewer(llm).ask(request, { language: 'EN', requireSay: false });

    expect(result?.answer.say).toBe('');
  });

  it.each([
    ['a note with an unknown sentiment', { criterion: 'scaling', sentiment: 'NEUTRAL', text: 'x' }],
    ['a note longer than 120 characters', { criterion: 'scaling', sentiment: 'POSITIVE', text: 'x'.repeat(121) }],
  ])('rejects %s', async (_name, note) => {
    const llm = new FakeLlmClient();
    llm.reply(
      JSON.stringify({ say: 'x', notes: [note], coveredTopics: [], requestPhaseChange: false }),
      interviewerReply('Valid'),
    );

    const result = await new Interviewer(llm).ask(request, { language: 'EN', requireSay: true });

    expect(result?.answer.say).toBe('Valid');
  });

  it('keeps a note of exactly 120 characters whole (spec 005/R12)', async () => {
    const llm = new FakeLlmClient();
    const note = { criterion: 'scaling', sentiment: 'POSITIVE', text: 'x'.repeat(120) };
    llm.reply(JSON.stringify({ say: 'x', notes: [note], coveredTopics: [], requestPhaseChange: false }));

    const result = await new Interviewer(llm).ask(request, { language: 'EN', requireSay: true });

    expect(result).toEqual({ fallback: false, answer: expect.objectContaining({ notes: [note] }) as unknown });
    expect(llm.requests).toHaveLength(1);
  });

  it('sends the fallback sentence with no notes after two answers with a note over 120 characters (spec 005/R12, R9)', async () => {
    const llm = new FakeLlmClient();
    const tooLong = JSON.stringify({
      say: 'x',
      notes: [{ criterion: 'scaling', sentiment: 'POSITIVE', text: 'x'.repeat(121) }],
      coveredTopics: [],
      requestPhaseChange: false,
    });
    llm.reply(tooLong, tooLong);

    const result = await new Interviewer(llm).ask(request, { language: 'EN', requireSay: true });

    expect(result).toEqual({
      fallback: true,
      answer: { say: FALLBACK_SENTENCES.EN, notes: [], coveredTopics: [], requestPhaseChange: false },
    });
    expect(llm.requests).toHaveLength(2);
  });

  it('returns undefined and does not retry when the signal aborts during the call', async () => {
    const llm = new FakeLlmClient();
    const controller = new AbortController();
    llm.reply(
      Promise.resolve().then(() => {
        controller.abort();
        return 'not json';
      }),
    );

    const result = await new Interviewer(llm).ask(request, {
      language: 'EN',
      requireSay: true,
      signal: controller.signal,
    });

    expect(result).toBeUndefined();
    expect(llm.requests).toHaveLength(1);
  });
});
