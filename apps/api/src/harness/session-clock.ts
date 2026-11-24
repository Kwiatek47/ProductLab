import { Injectable, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { Clock } from '../common/clock';
import { Timers } from '../common/timers';
import { EventBus } from '../events/event-bus';
import { EvaluationStarter } from './evaluation-starter';
import { HarnessService } from './harness.service';
import { SessionLifecycle } from './session-lifecycle';

/** The warning comes this long before the session deadline (spec 005/R15). */
export const WARNING_BEFORE_DEADLINE_MS = 5 * 60_000;

/**
 * The hard session limit (spec 005/R15 to R18): the warning 5 minutes
 * before the deadline, and the end at the deadline or on the user's request.
 * Timers live in process memory. The deadlines are timestamps in the live
 * state, so the timers are rebuilt when the API starts.
 */
@Injectable()
export class SessionClock implements OnApplicationBootstrap, OnModuleDestroy {
  /** Cancels the timers of each tracked session. */
  private readonly tracked = new Map<string, () => void>();
  private readonly ending = new Set<Promise<void>>();

  constructor(
    private readonly lifecycle: SessionLifecycle,
    private readonly harness: HarnessService,
    private readonly bus: EventBus,
    private readonly clock: Clock,
    private readonly timers: Timers,
    private readonly evaluations: EvaluationStarter,
  ) {}

  /** Rebuilds the timers of all sessions in progress after a restart (spec 005/R18). */
  async onApplicationBootstrap(): Promise<void> {
    for (const { sessionId, deadlineAt } of await this.lifecycle.liveDeadlines()) {
      this.track(sessionId, deadlineAt);
    }
  }

  /** Stops all timers and waits for the ends that already run. */
  async onModuleDestroy(): Promise<void> {
    for (const cancel of this.tracked.values()) cancel();
    this.tracked.clear();
    await Promise.all(this.ending);
  }

  /**
   * Starts the warning and deadline timers of a session. A warning time that
   * already passed is skipped: the client shows the warning from the deadline.
   */
  track(sessionId: string, deadlineAt: number): void {
    this.untrack(sessionId);
    const cancels: (() => void)[] = [];
    const warningAt = deadlineAt - WARNING_BEFORE_DEADLINE_MS;
    if (warningAt > this.clock.now()) {
      cancels.push(
        this.timers.at(warningAt, () => {
          const secondsLeft = Math.round((deadlineAt - this.clock.now()) / 1000);
          this.bus.publish(sessionId, { type: 'timer:warning', payload: { secondsLeft } });
        }),
      );
    }
    cancels.push(this.timers.at(deadlineAt, () => void this.end(sessionId)));
    this.tracked.set(sessionId, () => cancels.forEach((cancel) => cancel()));
  }

  /**
   * Ends the session (spec 005/R16, R17) on the session queue, so a running
   * interviewer call is dropped. Emits `session:status` and starts the
   * evaluation for EVALUATING. Does nothing when the session already ended.
   */
  end(sessionId: string): Promise<void> {
    this.untrack(sessionId);
    const ending = this.harness.interrupt(sessionId, async () => {
      const status = await this.lifecycle.endSession(sessionId);
      if (!status) return;
      this.bus.publish(sessionId, { type: 'session:status', payload: { status } });
      if (status === 'EVALUATING') this.evaluations.start(sessionId);
    });
    this.ending.add(ending);
    void ending.finally(() => this.ending.delete(ending));
    return ending;
  }

  private untrack(sessionId: string): void {
    this.tracked.get(sessionId)?.();
    this.tracked.delete(sessionId);
  }
}
