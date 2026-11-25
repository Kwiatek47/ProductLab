import { FakeClock } from './fake-clock';

describe('FakeClock', () => {
  it('runs a scheduled callback only when the clock reaches its time, at that time', () => {
    const clock = new FakeClock();
    const start = clock.now();
    const runs: number[] = [];
    clock.schedule(10_000, () => {
      runs.push(clock.now() - start);
    });

    clock.advance(9_999);
    expect(runs).toEqual([]);

    clock.advance(5_000);
    expect(runs).toEqual([10_000]);
    expect(clock.now() - start).toBe(14_999);
  });

  it('does not run a cancelled callback', () => {
    const clock = new FakeClock();
    const runs: string[] = [];
    const timer = clock.schedule(1_000, () => {
      runs.push('run');
    });

    timer.cancel();
    clock.advance(2_000);

    expect(runs).toEqual([]);
  });

  it('runs callbacks in time order, including one scheduled by an earlier callback', () => {
    const clock = new FakeClock();
    const runs: string[] = [];
    clock.schedule(3_000, () => {
      runs.push('b');
    });
    clock.schedule(1_000, () => {
      runs.push('a');
      clock.schedule(1_000, () => {
        runs.push('a2');
      });
    });

    clock.advance(5_000);

    expect(runs).toEqual(['a', 'a2', 'b']);
  });

  it('settle waits for the async work of the callbacks that ran', async () => {
    const clock = new FakeClock();
    let done = false;
    clock.schedule(1_000, async () => {
      await Promise.resolve();
      await Promise.resolve();
      done = true;
    });

    clock.advance(1_000);
    await clock.settle();

    expect(done).toBe(true);
  });
});
