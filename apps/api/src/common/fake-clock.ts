import { Clock } from './clock';
import { TimerCallback, TimerHandle, Timers } from './timers';

interface Scheduled {
  at: number;
  seq: number;
  callback: TimerCallback;
}

/**
 * Clock and timers for tests. Time moves only with `advance`, which runs the
 * due callbacks in time order. `settle` waits for their async work.
 * Used by unit tests and by createTestApp (test/test-app.ts).
 */
export class FakeClock extends Clock implements Timers {
  private current: number;
  private seq = 0;
  private scheduled: Scheduled[] = [];
  private running: Promise<unknown>[] = [];

  constructor(start = Date.parse('2026-11-24T10:00:00Z')) {
    super();
    this.current = start;
  }

  now(): number {
    return this.current;
  }

  schedule(delayMs: number, callback: TimerCallback): TimerHandle {
    const entry: Scheduled = { at: this.current + Math.max(0, delayMs), seq: this.seq++, callback };
    this.scheduled.push(entry);
    return { cancel: () => (this.scheduled = this.scheduled.filter((item) => item !== entry)) };
  }

  /** Moves time forward and runs every callback that becomes due, at its own time. */
  advance(milliseconds: number): void {
    const target = this.current + milliseconds;
    for (;;) {
      const due = this.scheduled
        .filter((item) => item.at <= target)
        .sort((a, b) => a.at - b.at || a.seq - b.seq)[0];
      if (!due) break;
      this.scheduled = this.scheduled.filter((item) => item !== due);
      this.current = Math.max(this.current, due.at);
      // Synchronous call: the callback sees its own time, and timers it schedules run in this advance.
      const result = due.callback();
      if (result) this.running.push(result);
    }
    this.current = target;
  }

  /** Waits until the async work of the callbacks that ran has finished, also work they started. */
  async settle(): Promise<void> {
    while (this.running.length > 0) {
      const running = this.running.splice(0);
      await Promise.allSettled(running);
    }
  }
}
