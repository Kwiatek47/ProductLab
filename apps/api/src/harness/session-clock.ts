import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { Clock } from '../common/clock';
import { TimerHandle, Timers } from '../common/timers';
import { EventBus } from '../events/event-bus';
import { EvaluationStarter } from './evaluation-starter';
import { HarnessService } from './harness.service';
import { SessionLifecycle } from './session-lifecycle';

/** The warning comes this long before the session deadline (spec 005/R15). */
export const WARNING_BEFORE_DEADLINE_MS = 5 * 60_000;

/** When an end fails (for example a short database outage), the end runs again after this time. */
export const END_RETRY_MS = 5_000;

interface TrackedSession {
  deadlineAt: number;
  cancel: () => void;
}

/**
 * The hard session limit (spec 005/R15 to R18): the warning 5 minutes
 * before the deadline, and the end at the deadline or on the user's request.
 * Also the phases (spec 005/R13, R14): the soft phase timer of the harness,
 * and the change to the next phase after the user accepts it.
 * Timers live in process memory. The deadlines are timestamps in the live
 * state, so the timers are rebuilt when the API starts.
 */
@Injectable()
export class SessionClock implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(SessionClock.name);
  private readonly tracked = new Map<string, TrackedSession>();
  /** Ends that run now. Never rejects. */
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
    for (const { sessionId, deadlineAt, phaseEndsAt } of await this.lifecycle.liveDeadlines()) {
      this.track(sessionId, deadlineAt, phaseEndsAt);
    }
  }

  /** Stops all timers and waits for the ends that already run. */
  async onModuleDestroy(): Promise<void> {
    for (const sessionId of [...this.tracked.keys()]) this.cancel(sessionId);
    await Promise.all(this.ending);
  }

  /**
   * Starts the warning and deadline timers of a session. A warning time that
   * already passed is skipped: the client shows the warning from the deadline.
   * `phaseEndsAt` starts the phase timer. Leave it out for the last phase,
   * or to keep the phase timer as it is (a retry after a failed end).
   */
  track(sessionId: string, deadlineAt: number, phaseEndsAt?: number): void {
    this.cancel(sessionId);
    if (phaseEndsAt !== undefined) this.harness.trackPhase(sessionId, phaseEndsAt);
    const handles: TimerHandle[] = [];
    const now = this.clock.now();
    const warningAt = deadlineAt - WARNING_BEFORE_DEADLINE_MS;
    if (warningAt > now) {
      handles.push(
        this.timers.schedule(warningAt - now, () => {
          const secondsLeft = Math.round((deadlineAt - this.clock.now()) / 1000);
          this.bus.publish(sessionId, { type: 'timer:warning', payload: { secondsLeft } });
        }),
      );
    }
    handles.push(
      this.timers.schedule(deadlineAt - now, () =>
        this.end(sessionId).catch((error: unknown) =>
          this.logger.error(`Session ${sessionId} did not end at the deadline: ${errorText(error)}`),
        ),
      ),
    );
    this.tracked.set(sessionId, { deadlineAt, cancel: () => handles.forEach((handle) => handle.cancel()) });
  }

  /**
   * Moves the session to its next phase after the user accepted the proposal
   * (spec 005/R14). Runs on the session queue, so a running interviewer
   * answer of the old phase is dropped. Emits `phase:changed`, starts the
   * phase timer of the new phase (none in the last phase), and the agent
   * asks the first question of the new phase. False when nothing changed.
   */
  async changePhase(sessionId: string): Promise<boolean> {
    let changed = false;
    let failure: { error: unknown } | undefined;
    await this.harness.interrupt(sessionId, async () => {
      try {
        const started = await this.lifecycle.startNextPhase(sessionId);
        if (!started) return;
        changed = true;
        const endsAt = started.phase.endsAt ?? new Date(this.clock.now()).toISOString();
        this.bus.publish(sessionId, { type: 'phase:changed', payload: { phase: started.phase, endsAt } });
        this.harness.trackPhase(sessionId, started.hasNextPhase ? Date.parse(endsAt) : undefined);
      } catch (error) {
        failure = { error };
      }
    });
    if (failure) throw failure.error;
    if (changed) void this.harness.handle(sessionId, { type: 'phase-start' });
    return changed;
  }

  /**
   * Stops the timers of one session without ending it, for example when the
   * session is deleted with the account.
   */
  cancel(sessionId: string): void {
    this.tracked.get(sessionId)?.cancel();
    this.tracked.delete(sessionId);
  }

  /**
   * Ends the session (spec 005/R16, R17) on the session queue, so a running
   * interviewer call is dropped. Emits `session:status` and starts the
   * evaluation for EVALUATING. Does nothing when the session already ended.
   * Rejects when the end failed; the timers then try again (END_RETRY_MS).
   */
  async end(sessionId: string): Promise<void> {
    const deadlineAt = this.tracked.get(sessionId)?.deadlineAt;
    this.cancel(sessionId);
    let failure: { error: unknown } | undefined;
    const ending = this.harness.interrupt(sessionId, async () => {
      try {
        const status = await this.lifecycle.endSession(sessionId);
        if (!status) return;
        this.bus.publish(sessionId, { type: 'session:status', payload: { status } });
        if (status === 'EVALUATING') this.evaluations.start(sessionId);
      } catch (error) {
        failure = { error };
      }
    });
    this.ending.add(ending);
    await ending;
    this.ending.delete(ending);
    if (!failure) {
      // Frees the per-session memory of the harness: the seen board and a pending own turn.
      this.harness.stop(sessionId);
      return;
    }
    // The session is still in progress: keep its hard limit.
    if (deadlineAt !== undefined) this.track(sessionId, Math.max(deadlineAt, this.clock.now() + END_RETRY_MS));
    throw failure.error;
  }
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
