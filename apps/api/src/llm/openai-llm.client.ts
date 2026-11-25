import { LlmClient, LlmRequest } from './llm.client';

export interface OpenAiConfig {
  apiKey: string;
  /** OPENAI_INTERVIEWER_MODEL. The model choice is open (ticket T02). */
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
}

/**
 * The only code that knows OpenAI. Plain fetch to the Chat Completions API
 * with structured output (JSON Schema, strict mode). Never logs the key.
 */
export class OpenAiLlmClient extends LlmClient {
  constructor(private readonly config: OpenAiConfig) {
    super();
  }

  async complete(request: LlmRequest, signal?: AbortSignal): Promise<string> {
    const timeout = AbortSignal.timeout(timeoutMilliseconds[request.purpose]);
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.config.apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: request.purpose === 'evaluator' ? this.config.evaluatorModel : this.config.interviewerModel,
        messages: request.messages,
        response_format: {
          type: 'json_schema',
          json_schema: { name: request.schemaName, schema: request.schema, strict: true },
        },
      }),
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
    if (!response.ok) {
      throw new Error(`OpenAI answered HTTP ${response.status}`);
    }
    const body = (await response.json()) as ChatCompletion;
    const content = body.choices?.[0]?.message?.content;
    if (typeof content !== 'string') {
      throw new Error('OpenAI answer has no content');
    }
    return content;
  }
}
