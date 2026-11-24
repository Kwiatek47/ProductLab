import { Injectable } from '@nestjs/common';
import { Clock } from './clock';

/**
 * Runs a callback at a point in time. Inject it instead of calling
 * setTimeout, so tests drive timers with the fake clock.
 */
export abstract class Timers {
  /**
   * Runs `callback` once at `at` (milliseconds since the Unix epoch).
   * A time in the past runs it at once. Returns a function that cancels it.
   */
  abstract at(at: number, callback: () => void): () => void;
}

@Injectable()
export class SystemTimers extends Timers {
  constructor(private readonly clock: Clock) {
    super();
  }

  at(at: number, callback: () => void): () => void {
    const handle = setTimeout(callback, Math.max(0, at - this.clock.now()));
    return () => clearTimeout(handle);
  }
}
