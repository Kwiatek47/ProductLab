import { deferred } from '../llm/fake-llm.client';
import { SessionQueue } from './session-queue';

/** Lets pending promise callbacks run. */
const flush = () => new Promise<void>((resolve) => setImmediate(resolve));

describe('SessionQueue', () => {
  it('handles the events of one session one at a time, in order', async () => {
    const log: string[] = [];
    const firstDone = deferred<void>();
    const queue = new SessionQueue<string>(async (_sessionId, event) => {
      log.push(`start ${event}`);
      if (event === 'first') await firstDone.promise;
      log.push(`end ${event}`);
    });

    const first = queue.push('s1', 'first');
    const second = queue.push('s1', 'second');
    await flush();

    expect(log).toEqual(['start first']);
    firstDone.resolve();
    await Promise.all([first, second]);
    expect(log).toEqual(['start first', 'end first', 'start second', 'end second']);
  });

  it('aborts the signal of the running event when a newer event of the same session arrives', async () => {
    const signals: AbortSignal[] = [];
    const firstDone = deferred<void>();
    const queue = new SessionQueue<string>(async (_sessionId, event, signal) => {
      signals.push(signal);
      if (event === 'first') await firstDone.promise;
    });

    const first = queue.push('s1', 'first');
    await flush();
    const second = queue.push('s1', 'second');

    expect(signals[0]?.aborted).toBe(true);
    firstDone.resolve();
    await Promise.all([first, second]);
    expect(signals[1]?.aborted).toBe(false);
  });

  it('runs the events of different sessions in parallel', async () => {
    const started: string[] = [];
    const blocked = deferred<void>();
    const queue = new SessionQueue<string>(async (sessionId) => {
      started.push(sessionId);
      await blocked.promise;
    });

    const pending = [queue.push('s1', 'a'), queue.push('s2', 'b')];
    await flush();

    expect(started).toEqual(['s1', 's2']);
    blocked.resolve();
    await Promise.all(pending);
  });

  it('handles the next event after a handler fails', async () => {
    const handled: string[] = [];
    const queue = new SessionQueue<string>((_sessionId, event) => {
      if (event === 'bad') return Promise.reject(new Error('boom'));
      handled.push(event);
      return Promise.resolve();
    }, () => undefined);

    await Promise.all([queue.push('s1', 'bad'), queue.push('s1', 'good')]);

    expect(handled).toEqual(['good']);
  });
});
