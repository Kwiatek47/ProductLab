import type { InterviewerAnswer } from '../harness/interviewer';
import { LlmClient, LlmRequest } from './llm.client';

/** What the fake answers to one call: text, an error, or a promise the test resolves later. */
export type FakeLlmReply = string | Error | Promise<string>;

/**
 * LlmClient without a network. It records every request. Tests queue replies
 * with `reply()`. Without a queued reply it answers `defaultReply(request, callNumber)`.
 * It ignores the abort signal on purpose: a slow model may still answer after a newer event.
 */
export class FakeLlmClient extends LlmClient {
  readonly requests: LlmRequest[] = [];
  private readonly queued: FakeLlmReply[] = [];

  constructor(
    private readonly defaultReply: (request: LlmRequest, callNumber: number) => string = (_request, callNumber) =>
      interviewerReply(`Fake question ${callNumber}`),
  ) {
    super();
  }

  /** Queues the replies of the next calls, in order. */
  reply(...replies: FakeLlmReply[]): void {
    this.queued.push(...replies);
  }

  complete(request: LlmRequest): Promise<string> {
    this.requests.push(request);
    const next = this.queued.shift() ?? this.defaultReply(request, this.requests.length);
    if (next instanceof Error) return Promise.reject(next);
    return Promise.resolve(next);
  }
}

/** A valid interviewer answer as the model would send it. `extra` sets the other fields. */
export function interviewerReply(say: string, extra: Partial<Omit<InterviewerAnswer, 'say'>> = {}): string {
  return JSON.stringify({ say, notes: [], coveredTopics: [], requestPhaseChange: false, ...extra });
}

/** A promise that a test resolves by hand, to simulate a slow model. */
export function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void } {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
