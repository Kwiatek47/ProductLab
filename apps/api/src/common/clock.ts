/**
 * Source of the current time. Inject it instead of calling Date.now(),
 * so tests can replace it with a fake clock.
 */
export abstract class Clock {
  /** Milliseconds since the Unix epoch. */
  abstract now(): number;
}

export class SystemClock extends Clock {
  now(): number {
    return Date.now();
  }
}
