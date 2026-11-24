export type QueueHandler<E> = (sessionId: string, event: E, signal: AbortSignal) => Promise<void>;
export type QueueErrorHandler = (error: unknown, sessionId: string) => void;

interface SessionLane {
  tail: Promise<void>;
  /** Controller of the newest event. A newer event aborts it. */
  latest: AbortController;
}

/**
 * Handles the events of one session one at a time (spec 005/R4).
 * A newer event aborts the signal of the event that runs or waits, so its
 * answer is dropped. Different sessions do not wait for each other.
 * In process memory: one API instance (architecture.md, "Scaling path").
 */
export class SessionQueue<E> {
  private readonly lanes = new Map<string, SessionLane>();

  constructor(
    private readonly handler: QueueHandler<E>,
    private readonly onError: QueueErrorHandler = (error) => console.error(error),
  ) {}

  /** Aborts the signal of the event that runs or waits, without a newer event. */
  cancel(sessionId: string): void {
    this.lanes.get(sessionId)?.latest.abort();
  }

  /** Resolves when the event was handled. Never rejects. */
  push(sessionId: string, event: E): Promise<void> {
    const lane = this.lanes.get(sessionId);
    lane?.latest.abort();
    const controller = new AbortController();
    const tail = (lane?.tail ?? Promise.resolve())
      .then(() => this.handler(sessionId, event, controller.signal))
      .catch((error: unknown) => this.onError(error, sessionId))
      .finally(() => {
        if (this.lanes.get(sessionId)?.latest === controller) this.lanes.delete(sessionId);
      });
    this.lanes.set(sessionId, { tail, latest: controller });
    return tail;
  }
}
