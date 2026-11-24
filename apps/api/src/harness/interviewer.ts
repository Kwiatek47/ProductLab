import { Logger } from '@nestjs/common';
import type { Language } from '../generated/prisma/client';
import { LlmClient, LlmRequest } from '../llm/llm.client';

/** A live note (spec 005/R12). T08 stores and emits them. */
export interface InterviewerNote {
  criterion: string;
  sentiment: 'POSITIVE' | 'NEGATIVE';
  text: string;
}

/** The one structured answer of the interviewer per turn (spec 005/R8). */
export interface InterviewerAnswer {
  /** Text for the user. May be empty when the agent stays silent. */
  say: string;
  notes: InterviewerNote[];
  coveredTopics: string[];
  requestPhaseChange: boolean;
}

export const NOTE_MAX_LENGTH = 120;

/**
 * JSON Schema sent to the model (OpenAI structured output, strict mode).
 * Strict mode does not accept `maxLength`, so parseInterviewerAnswer checks the note length.
 */
export const INTERVIEWER_ANSWER_SCHEMA: Record<string, unknown> = {
  type: 'object',
  additionalProperties: false,
  required: ['say', 'notes', 'coveredTopics', 'requestPhaseChange'],
  properties: {
    say: { type: 'string' },
    notes: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['criterion', 'sentiment', 'text'],
        properties: {
          criterion: { type: 'string' },
          sentiment: { type: 'string', enum: ['POSITIVE', 'NEGATIVE'] },
          text: { type: 'string' },
        },
      },
    },
    coveredTopics: { type: 'array', items: { type: 'string' } },
    requestPhaseChange: { type: 'boolean' },
  },
};

/** Sent when the model fails twice (spec 005/R9, NFR6). The session continues. */
export const FALLBACK_SENTENCES: Record<Language, string> = {
  PL: 'Przepraszam, mam chwilowy problem techniczny. Opowiedz proszę dalej o swoim rozwiązaniu.',
  EN: 'Sorry, I have a short technical problem. Please tell me more about your solution.',
};

export interface AskOptions {
  language: Language;
  /** True when the turn must answer the user: an empty `say` is then invalid. */
  requireSay: boolean;
  signal?: AbortSignal;
}

export interface InterviewerResult {
  answer: InterviewerAnswer;
  /** True when the answer is the fallback sentence. */
  fallback: boolean;
}

/**
 * One interviewer turn: one LLM call, one retry on a broken answer or an
 * error, then the fallback sentence (spec 005/R9). Returns undefined when
 * the signal aborted: a newer event replaced this turn.
 */
export class Interviewer {
  private readonly logger = new Logger(Interviewer.name);

  constructor(private readonly llm: LlmClient) {}

  async ask(request: LlmRequest, options: AskOptions): Promise<InterviewerResult | undefined> {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const raw = await this.llm.complete(request, options.signal).catch((error: unknown) => {
        if (!options.signal?.aborted) {
          // Only the error message: it never holds the key or the conversation.
          this.logger.warn(`Interviewer call ${attempt + 1} failed: ${error instanceof Error ? error.message : String(error)}`);
        }
        return undefined;
      });
      if (options.signal?.aborted) return undefined;
      const answer = raw === undefined ? undefined : parseInterviewerAnswer(raw, options.requireSay);
      if (answer) return { answer, fallback: false };
      if (raw !== undefined) this.logger.warn(`Interviewer answer ${attempt + 1} does not match the schema`);
    }
    return {
      answer: { say: FALLBACK_SENTENCES[options.language], notes: [], coveredTopics: [], requestPhaseChange: false },
      fallback: true,
    };
  }
}

/** Returns the answer when it matches the schema, else undefined. */
export function parseInterviewerAnswer(raw: string, requireSay: boolean): InterviewerAnswer | undefined {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return undefined;
  }
  if (!isRecord(value)) return undefined;
  const { say, notes, coveredTopics, requestPhaseChange } = value;
  if (typeof say !== 'string' || (requireSay && say.trim() === '')) return undefined;
  if (!Array.isArray(notes) || !notes.every(isNote)) return undefined;
  if (!Array.isArray(coveredTopics) || !coveredTopics.every((topic) => typeof topic === 'string')) return undefined;
  if (typeof requestPhaseChange !== 'boolean') return undefined;
  return { say: say.trim(), notes, coveredTopics, requestPhaseChange };
}

function isNote(value: unknown): value is InterviewerNote {
  return (
    isRecord(value) &&
    typeof value.criterion === 'string' &&
    (value.sentiment === 'POSITIVE' || value.sentiment === 'NEGATIVE') &&
    typeof value.text === 'string' &&
    value.text.length <= NOTE_MAX_LENGTH
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
