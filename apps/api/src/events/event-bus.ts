import { Injectable } from '@nestjs/common';
import type { SessionStatus } from '../generated/prisma/client';
import type { ObservationView, RequirementView } from '../sessions/requirement-views';
import type { MessageView, PhaseState } from '../sessions/session-views';
import type { PhaseView } from '../harness/interview-sessions';

/**
 * Server events of a live session (docs/api.md, "Server to client").
 * `type` is the Socket.IO event name, `payload` its data.
 */
export type SessionEvent =
  | { type: 'message:new'; payload: MessageView }
  | { type: 'agent:thinking'; payload: { active: boolean } }
  | { type: 'session:status'; payload: { status: SessionStatus } }
  | { type: 'requirement:new'; payload: RequirementView }
  | { type: 'observation:new'; payload: ObservationView }
  | { type: 'timer:warning'; payload: { secondsLeft: number } }
  | { type: 'phase:proposed'; payload: { nextPhase: PhaseView } }
  | { type: 'phase:changed'; payload: { phase: PhaseState; endsAt: string } };

export type SessionEventListener = (sessionId: string, event: SessionEvent) => void;

/**
 * Internal events from the harness (and later the evaluation) to the realtime
 * gateway. The harness never calls the gateway (architecture.md, "Rules").
 * In process memory: one API instance.
 */
@Injectable()
export class EventBus {
  private readonly listeners = new Set<SessionEventListener>();

  /** Returns a function that removes the listener. */
  subscribe(listener: SessionEventListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  publish(sessionId: string, event: SessionEvent): void {
    for (const listener of this.listeners) listener(sessionId, event);
  }
}
