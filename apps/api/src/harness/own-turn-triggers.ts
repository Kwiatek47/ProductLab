import { Clock } from '../common/clock';
import { TimerHandle, Timers } from '../common/timers';

/** Triggers of turns the agent takes on its own (spec 005/R7). */
export type OwnTrigger = 'board-change' | 'silence' | 'phase-timer';

/** A board change triggers a turn this long after the last change. */
export const BOARD_QUIET_MS = 10_000;
/** Silence: this long without a user message or a board change. */
export const SILENCE_MS = 60_000;
/** The agent speaks on its own at most once in this time. */
export const OWN_TURN_SPACING_MS = 20_000;

interface SessionTriggers {
  timers: Map<OwnTrigger, TimerHandle>;
  lastOwnTurnAt?: number;
}

/**
 * Decides when the agent takes a turn on its own (spec 005/R7): 10 seconds
 * after the last board change, after 60 seconds of silence, and when the
 * phase time is up. Never sooner than 20 seconds after its previous own
 * turn. A user message does not go through here: it is always answered at
 * once. In process memory: one API instance.
 */
export class OwnTurnTriggers {
  private readonly sessions = new Map<string, SessionTriggers>();

  constructor(
    private readonly clock: Clock,
    private readonly timers: Timers,
    private readonly fire: (sessionId: string, trigger: OwnTrigger) => void | Promise<void>,
  ) {}

  /** Call on every accepted board change that is more than a move. It is user activity too. */
  boardChanged(sessionId: string): void {
    this.wait(sessionId, 'board-change', BOARD_QUIET_MS);
    this.userActive(sessionId);
  }

  /** The user did something: the silence time starts again. */
  userActive(sessionId: string): void {
    this.wait(sessionId, 'silence', SILENCE_MS);
  }

  /** The phase timer fires at `at` (ms since the Unix epoch). Undefined cancels it. */
  phaseEndsAt(sessionId: string, at: number | undefined): void {
    if (at === undefined) this.cancel(sessionId, 'phase-timer');
    else this.wait(sessionId, 'phase-timer', at - this.clock.now());
  }

  /** Tries a trigger again later, for example after a recording ended. */
  retry(sessionId: string, trigger: OwnTrigger): void {
    const delays: Record<OwnTrigger, number> = {
      'board-change': BOARD_QUIET_MS,
      silence: SILENCE_MS,
      'phase-timer': OWN_TURN_SPACING_MS,
    };
    this.wait(sessionId, trigger, delays[trigger]);
  }

  /** Cancels the pending triggers of a session, for example when it ends. */
  forget(sessionId: string): void {
    this.sessions.get(sessionId)?.timers.forEach((timer) => timer.cancel());
    this.sessions.delete(sessionId);
  }

  private cancel(sessionId: string, trigger: OwnTrigger): void {
    const state = this.sessions.get(sessionId);
    state?.timers.get(trigger)?.cancel();
    state?.timers.delete(trigger);
  }

  private wait(sessionId: string, trigger: OwnTrigger, delayMs: number): void {
    const state = this.state(sessionId);
    state.timers.get(trigger)?.cancel();
    state.timers.set(
      trigger,
      this.timers.schedule(delayMs, () => this.due(sessionId, trigger)),
    );
  }

  /** Returns the work of the turn, so a fake clock can wait for it. */
  private due(sessionId: string, trigger: OwnTrigger): void | Promise<void> {
    const state = this.state(sessionId);
    state.timers.delete(trigger);
    const now = this.clock.now();
    const allowedAt = (state.lastOwnTurnAt ?? -Infinity) + OWN_TURN_SPACING_MS;
    if (now < allowedAt) {
      this.wait(sessionId, trigger, allowedAt - now);
      return;
    }
    state.lastOwnTurnAt = now;
    return this.fire(sessionId, trigger);
  }

  private state(sessionId: string): SessionTriggers {
    let state = this.sessions.get(sessionId);
    if (!state) {
      state = { timers: new Map() };
      this.sessions.set(sessionId, state);
    }
    return state;
  }
}
