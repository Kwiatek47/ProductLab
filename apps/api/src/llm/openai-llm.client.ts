import { Logger } from '@nestjs/common';
import { LlmClient, LlmRequest } from './llm.client';

export interface OpenAiConfig {
  apiKey: string;
  /** OPENAI_INTERVIEWER_MODEL. The chosen model is in the architecture.md decision log. */
  interviewerModel: string;
  /** OPENAI_EVALUATOR_MODEL, for the one call after the session (spec 007/R2). */
  evaluatorModel: string;
}

const endpoint = 'https://api.openai.com/v1/chat/completions';
/**
 * One interviewer turn must stay fast (NFR2). The evaluation runs in the
 * background and reads the whole session, so it may take longer.
 * A timeout counts as a failed call (spec 005, "Edge cases"; spec 007/R3).
 */
const timeoutMilliseconds = { interviewer: 20_000, evaluator: 90_000 } as const;

interface ChatCompletion {
  choices?: { message?: { content?: string | null } }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number; prompt_tokens_details?: { cached_tokens?: number } };
}

interface OpenAiError {
  error?: { code?: unknown };
}

/**
 * The only code that knows OpenAI. Plain fetch to the Chat Completions API
 * with structured output (JSON Schema, strict mode). Never logs the key.
 */
export class OpenAiLlmClient extends LlmClient {
  private readonly logger = new Logger('OpenAiLlmClient');

  constructor(private readonly config: OpenAiConfig) {
    super();
  }

  async complete(request: LlmRequest, signal?: AbortSignal): Promise<string> {
    const timeout = AbortSignal.timeout(timeoutMilliseconds[request.purpose]);
    const model = request.purpose === 'evaluator' ? this.config.evaluatorModel : this.config.interviewerModel;
    const startedAt = Date.now();
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.config.apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        messages: request.messages,
        response_format: {
          type: 'json_schema',
          json_schema: { name: request.schemaName, schema: request.schema, strict: true },
        },
      }),
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
    if (!response.ok) {
      throw new Error(`OpenAI answered HTTP ${response.status}${await errorCode(response)}`);
    }
    const body = (await response.json()) as ChatCompletion;
    // One line per call: the T24 trial reads time and tokens from it to check NFR2 and NFR17.
    const usage = body.usage;
    this.logger.log(
      `llm_call purpose=${request.purpose} model=${model} ms=${Date.now() - startedAt}` +
        ` prompt_tokens=${usage?.prompt_tokens ?? 0} cached_tokens=${usage?.prompt_tokens_details?.cached_tokens ?? 0}` +
        ` completion_tokens=${usage?.completion_tokens ?? 0}`,
    );
    const content = body.choices?.[0]?.message?.content;
    if (typeof content !== 'string') {
      throw new Error('OpenAI answer has no content');
    }
    return content;
  }
}

/**
 * The OpenAI error code, for example "model_not_found", in brackets. Only the
 * code: the error message of a wrong key shows a part of that key.
 */
async function errorCode(response: Response): Promise<string> {
  try {
    const code = ((await response.json()) as OpenAiError).error?.code;
    return typeof code === 'string' && /^[a-z0-9_.-]{1,64}$/i.test(code) ? ` (${code})` : '';
  } catch {
    return '';
  }
}
