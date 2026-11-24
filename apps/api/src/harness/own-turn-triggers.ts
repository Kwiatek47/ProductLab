import { Clock } from '../common/clock';
import { TimerHandle, Timers } from '../common/timers';

/** Triggers of turns the agent takes on its own (spec 005/R7). T07 adds silence and the phase timer. */
export type OwnTrigger = 'board-change';

/** A board change triggers a turn this long after the last change. */
export const BOARD_QUIET_MS = 10_000;
/** The agent speaks on its own at most once in this time. */
export const OWN_TURN_SPACING_MS = 20_000;

interface SessionTriggers {
  timer?: TimerHandle;
  lastOwnTurnAt?: number;
}

/**
 * Decides when the agent takes a turn on its own (spec 005/R7): 10 seconds
 * after the last board change, and never sooner than 20 seconds after its
 * previous own turn. A user message does not go through here: it is always
 * answered at once. In process memory: one API instance.
 */
export class OwnTurnTriggers {
  private readonly sessions = new Map<string, SessionTriggers>();

  constructor(
    private readonly clock: Clock,
    private readonly timers: Timers,
    private readonly fire: (sessionId: string, trigger: OwnTrigger) => void | Promise<void>,
  ) {}

  /** Call on every accepted board change that is more than a move. */
  boardChanged(sessionId: string): void {
    this.wait(sessionId, BOARD_QUIET_MS);
  }

  /** Cancels the pending trigger of a session, for example when it ends. */
  forget(sessionId: string): void {
    this.sessions.get(sessionId)?.timer?.cancel();
    this.sessions.delete(sessionId);
  }

  private wait(sessionId: string, delayMs: number): void {
    const state = this.state(sessionId);
    state.timer?.cancel();
    state.timer = this.timers.schedule(delayMs, () => this.due(sessionId));
  }

  /** Returns the work of the turn, so a fake clock can wait for it. */
  private due(sessionId: string): void | Promise<void> {
    const state = this.state(sessionId);
    state.timer = undefined;
    const now = this.clock.now();
    const allowedAt = (state.lastOwnTurnAt ?? -Infinity) + OWN_TURN_SPACING_MS;
    if (now < allowedAt) {
      this.wait(sessionId, allowedAt - now);
      return;
    }
    state.lastOwnTurnAt = now;
    return this.fire(sessionId, 'board-change');
  }

  private state(sessionId: string): SessionTriggers {
    let state = this.sessions.get(sessionId);
    if (!state) {
      state = {};
      this.sessions.set(sessionId, state);
    }
    return state;
  }
}
