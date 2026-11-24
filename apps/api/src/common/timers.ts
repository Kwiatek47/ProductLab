import { Logger } from '@nestjs/common';

/** A scheduled callback. `cancel` is safe to call more than once and after the run. */
export interface TimerHandle {
  cancel(): void;
}

/** A callback may return a promise. It must handle its own errors. */
export type TimerCallback = () => void | Promise<void>;

/**
 * Runs code later. Inject it instead of calling setTimeout, so tests can
 * move time with a fake clock (see FakeClock) and never sleep.
 */
export abstract class Timers {
  abstract schedule(delayMs: number, callback: TimerCallback): TimerHandle;
}

export class SystemTimers extends Timers {
  private readonly logger = new Logger(SystemTimers.name);

  schedule(delayMs: number, callback: TimerCallback): TimerHandle {
    const timeout = setTimeout(() => {
      Promise.resolve()
        .then(callback)
        .catch((error: unknown) => this.logger.error(error instanceof Error ? error.stack : String(error)));
    }, Math.max(0, delayMs));
    // A pending timer does not keep the process alive. The live state is in Redis.
    timeout.unref();
    return { cancel: () => clearTimeout(timeout) };
  }
}
