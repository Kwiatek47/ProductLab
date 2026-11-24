import { SystemClock } from './clock';
import { FakeClock } from './fake-clock';
import { SystemTimers } from './timers';

describe('SystemTimers', () => {
  beforeEach(() => jest.useFakeTimers({ now: Date.parse('2026-11-24T10:00:00Z') }));
  afterEach(() => jest.useRealTimers());

  it('runs the callback at the given time, and not before', () => {
    const timers = new SystemTimers(new SystemClock());
    const callback = jest.fn();

    timers.at(Date.now() + 5_000, callback);
    jest.advanceTimersByTime(4_999);
    expect(callback).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);

    expect(callback).toHaveBeenCalledTimes(1);
  });

  it('runs a callback for a past time at once, and never after cancel', () => {
    const timers = new SystemTimers(new SystemClock());
    const past = jest.fn();
    const cancelled = jest.fn();

    timers.at(Date.now() - 1_000, past);
    const cancel = timers.at(Date.now() + 1_000, cancelled);
    cancel();
    jest.advanceTimersByTime(10_000);

    expect(past).toHaveBeenCalledTimes(1);
    expect(cancelled).not.toHaveBeenCalled();
  });
});

describe('FakeClock', () => {
  it('runs due callbacks in time order when it advances, each at its own time', () => {
    const clock = new FakeClock();
    const start = clock.now();
    const seen: string[] = [];

    clock.at(start + 2_000, () => seen.push(`second at ${clock.now() - start}`));
    clock.at(start + 1_000, () => seen.push(`first at ${clock.now() - start}`));
    clock.at(start + 9_000, () => seen.push('too late'));
    clock.advance(5_000);

    expect(seen).toEqual(['first at 1000', 'second at 2000']);
    expect(clock.now()).toBe(start + 5_000);
  });

  it('does not run a cancelled callback', () => {
    const clock = new FakeClock();
    const callback = jest.fn();

    const cancel = clock.at(clock.now() + 1_000, callback);
    cancel();
    clock.advance(1_000);

    expect(callback).not.toHaveBeenCalled();
  });
});
