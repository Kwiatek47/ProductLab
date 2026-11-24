import type { Language } from '../generated/prisma/client';

/** One message of an LLM conversation. */
export interface LlmMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

/**
 * One call with structured output. The answer must be a JSON document that
 * matches `schema`. The caller validates it again: a model can break the format.
 */
export interface LlmRequest {
  /** Which model to use: the interviewer of a live turn, or the evaluator after the session (spec 007/R2). */
  purpose: 'interviewer' | 'evaluator';
  /** Language of the session. The prompt names it too; the offline client needs it to pick its question. */
  language: Language;
  messages: LlmMessage[];
  schemaName: string;
  /** JSON Schema of the answer. */
  schema: Record<string, unknown>;
}

/**
 * The only way the app talks to an LLM (architecture.md, "Scaling path").
 * Tests use FakeLlmClient. Only openai-llm.client.ts knows OpenAI.
 */
export abstract class LlmClient {
  /** Returns the raw answer text. Rejects on a network or API error, or when `signal` aborts. */
  abstract complete(request: LlmRequest, signal?: AbortSignal): Promise<string>;
}
