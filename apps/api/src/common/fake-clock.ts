import { Clock } from './clock';
import { Timers } from './timers';

interface FakeTimer {
  at: number;
  callback: () => void;
}

/**
 * A clock and timers that tests move forward by hand (never sleep in a test).
 * `advance()` runs the due timers in time order; during each callback
 * `now()` is the time of that timer.
 */
export class FakeClock implements Clock, Timers {
  private current = Date.parse('2026-11-24T10:00:00Z');
  private readonly timers = new Set<FakeTimer>();

  now(): number {
    return this.current;
  }

  at(at: number, callback: () => void): () => void {
    const timer = { at, callback };
    this.timers.add(timer);
    return () => this.timers.delete(timer);
  }

  advance(milliseconds: number): void {
    const target = this.current + milliseconds;
    for (let timer = this.nextDue(target); timer; timer = this.nextDue(target)) {
      this.timers.delete(timer);
      this.current = Math.max(this.current, timer.at);
      timer.callback();
    }
    this.current = target;
  }

  private nextDue(target: number): FakeTimer | undefined {
    let next: FakeTimer | undefined;
    for (const timer of this.timers) {
      if (timer.at <= target && (!next || timer.at < next.at)) next = timer;
    }
    return next;
  }
}
