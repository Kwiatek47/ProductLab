import { Global, Logger, Module } from '@nestjs/common';
import { criterionKeysOf } from '../evaluation/evaluator';
import { evaluatorReply, interviewerReply } from './fake-llm.client';
import type { Language } from '../generated/prisma/client';
import { LlmClient, LlmRequest } from './llm.client';
import { OpenAiLlmClient } from './openai-llm.client';

const OFFLINE_QUESTIONS: Record<Language, string> = {
  PL: 'Tryb offline: brak klucza OpenAI. Opisz proszę, od jakich komponentów zaczniesz i dlaczego.',
  EN: 'Offline mode: there is no OpenAI key. Please describe which components you will start with and why.',
};

/** The fixed result of the offline evaluator, so a local session ends with a full result screen. */
const OFFLINE_EVALUATION: Record<Language, { justification: string; strengths: string[]; improvements: string[] }> = {
  PL: {
    justification: 'Tryb offline: brak klucza OpenAI. To stała ocena, która nie opisuje Twojej sesji.',
    strengths: [
      'Tryb offline: ukończyłeś sesję do końca.',
      'Tryb offline: ta mocna strona jest stałym tekstem.',
      'Tryb offline: prawdziwa ocena wymaga klucza OpenAI.',
    ],
    improvements: [
      'Tryb offline: ustaw OPENAI_API_KEY, aby dostać prawdziwą ocenę.',
      'Tryb offline: ta wskazówka jest stałym tekstem.',
      'Tryb offline: wynik 50 na 100 nie mówi nic o Twojej pracy.',
    ],
  },
  EN: {
    justification: 'Offline mode: there is no OpenAI key. This is a fixed score that does not describe your session.',
    strengths: [
      'Offline mode: you finished the session.',
      'Offline mode: this strength is a fixed text.',
      'Offline mode: a real evaluation needs an OpenAI key.',
    ],
    improvements: [
      'Offline mode: set OPENAI_API_KEY to get a real evaluation.',
      'Offline mode: this hint is a fixed text.',
      'Offline mode: the score 50 of 100 says nothing about your work.',
    ],
  },
};

/** Every criterion gets this score offline: the overall score is 50. */
const OFFLINE_SCORE = 3;

/**
 * The AI without OpenAI, used only when OPENAI_API_KEY is not set. The
 * interviewer always asks the same fixed question. The evaluator gives a
 * fixed result marked as offline, so the app works from start to end
 * locally. Both answer in the session language. It keeps no state.
 */
export class OfflineLlmClient extends LlmClient {
  complete(request: LlmRequest): Promise<string> {
    if (request.purpose === 'evaluator') {
      const keys = criterionKeysOf(request);
      return Promise.resolve(
        evaluatorReply(
          keys,
          keys.map(() => OFFLINE_SCORE),
          OFFLINE_EVALUATION[request.language],
        ),
      );
    }
    return Promise.resolve(interviewerReply(OFFLINE_QUESTIONS[request.language]));
  }
}

/**
 * With OPENAI_API_KEY the app uses OpenAI and needs OPENAI_INTERVIEWER_MODEL
 * and OPENAI_EVALUATOR_MODEL.
 * Without the key (local development, CI) it uses the offline client and
 * logs a warning. Tests replace the provider with FakeLlmClient.
 */
export function createLlmClient(env: NodeJS.ProcessEnv = process.env): LlmClient {
  if (env.OPENAI_API_KEY) {
    if (!env.OPENAI_INTERVIEWER_MODEL) {
      throw new Error('Environment variable OPENAI_INTERVIEWER_MODEL is not set. See .env.example.');
    }
    if (!env.OPENAI_EVALUATOR_MODEL) {
      throw new Error('Environment variable OPENAI_EVALUATOR_MODEL is not set. See .env.example.');
    }
    return new OpenAiLlmClient({
      apiKey: env.OPENAI_API_KEY,
      interviewerModel: env.OPENAI_INTERVIEWER_MODEL,
      evaluatorModel: env.OPENAI_EVALUATOR_MODEL,
    });
  }
  new Logger('LlmModule').warn(
    'OPENAI_API_KEY is not set. The interviewer asks a fixed question and the evaluator gives a fixed result (offline mode).',
  );
  return new OfflineLlmClient();
}

@Global()
@Module({
  providers: [{ provide: LlmClient, useFactory: () => createLlmClient() }],
  exports: [LlmClient],
})
export class LlmModule {}
