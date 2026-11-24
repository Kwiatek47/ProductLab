import { Global, Logger, Module } from '@nestjs/common';
import { interviewerReply } from './fake-llm.client';
import type { Language } from '../generated/prisma/client';
import { LlmClient, LlmRequest } from './llm.client';
import { OpenAiLlmClient } from './openai-llm.client';

const OFFLINE_QUESTIONS: Record<Language, string> = {
  PL: 'Tryb offline: brak klucza OpenAI. Opisz proszę, od jakich komponentów zaczniesz i dlaczego.',
  EN: 'Offline mode: there is no OpenAI key. Please describe which components you will start with and why.',
};

/**
 * The interviewer without OpenAI: always the same fixed question, in the
 * session language. Used only when OPENAI_API_KEY is not set. It keeps no state.
 */
export class OfflineLlmClient extends LlmClient {
  complete(request: LlmRequest): Promise<string> {
    return Promise.resolve(interviewerReply(OFFLINE_QUESTIONS[request.language]));
  }
}

/**
 * With OPENAI_API_KEY the app uses OpenAI and needs OPENAI_INTERVIEWER_MODEL.
 * Without the key (local development, CI) it uses the offline client and
 * logs a warning. Tests replace the provider with FakeLlmClient.
 */
export function createLlmClient(env: NodeJS.ProcessEnv = process.env): LlmClient {
  if (env.OPENAI_API_KEY) {
    if (!env.OPENAI_INTERVIEWER_MODEL) {
      throw new Error('Environment variable OPENAI_INTERVIEWER_MODEL is not set. See .env.example.');
    }
    return new OpenAiLlmClient({ apiKey: env.OPENAI_API_KEY, interviewerModel: env.OPENAI_INTERVIEWER_MODEL });
  }
  new Logger('LlmModule').warn('OPENAI_API_KEY is not set. The interviewer runs offline with a fixed question.');
  return new OfflineLlmClient();
}

@Global()
@Module({
  providers: [{ provide: LlmClient, useFactory: () => createLlmClient() }],
  exports: [LlmClient],
})
export class LlmModule {}
