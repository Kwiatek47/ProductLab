import { Global, Logger, Module } from '@nestjs/common';
import { requireEnv } from '../env';
import { FakeLlmClient, interviewerReply } from './fake-llm.client';
import { LlmClient } from './llm.client';
import { OpenAiLlmClient } from './openai-llm.client';

/** Answer of the offline interviewer, used only when OPENAI_API_KEY is not set. */
const offlineSay =
  'Tryb offline: brak klucza OpenAI. Opisz proszę, od jakich komponentów zaczniesz i dlaczego.';

/**
 * With OPENAI_API_KEY the app uses OpenAI and needs OPENAI_INTERVIEWER_MODEL.
 * Without the key (local development, CI) it uses an offline fake that
 * always asks the same question, and logs a warning. Tests replace it.
 */
export function createLlmClient(env: NodeJS.ProcessEnv = process.env): LlmClient {
  if (env.OPENAI_API_KEY) {
    return new OpenAiLlmClient({
      apiKey: env.OPENAI_API_KEY,
      interviewerModel: env.OPENAI_INTERVIEWER_MODEL ?? requireEnv('OPENAI_INTERVIEWER_MODEL'),
    });
  }
  new Logger('LlmModule').warn('OPENAI_API_KEY is not set. The interviewer runs offline with a fixed question.');
  return new FakeLlmClient(() => interviewerReply(offlineSay));
}

@Global()
@Module({
  providers: [{ provide: LlmClient, useFactory: () => createLlmClient() }],
  exports: [LlmClient],
})
export class LlmModule {}
