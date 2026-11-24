import { PhaseDefinition } from '../catalog/definitions';

/** Why the agent takes a turn. T06 adds the board change, T07 the timers. */
export type TurnTrigger = 'start' | 'user-message';

/** Turns the user caused. Every other trigger is an own-initiative turn of the agent. */
const USER_TRIGGERS: ReadonlySet<TurnTrigger> = new Set<TurnTrigger>(['start', 'user-message']);

/** True for a turn the agent takes on its own, for example after a board change or silence. */
export function isOwnInitiative(trigger: TurnTrigger): boolean {
  return !USER_TRIGGERS.has(trigger);
}

export interface PlanInput {
  trigger: TurnTrigger;
  phase: PhaseDefinition;
  /** Times in milliseconds since the Unix epoch. */
  now: number;
  phaseEndsAt: number;
  deadlineAt: number;
}

/**
 * The interview plan gives the interviewer one hint per turn (spec 005/R6).
 * Minimal version: phase and time. T08 adds covered topics and requirement releases.
 */
export function interviewHint(input: PlanInput): string {
  const task =
    input.trigger === 'start'
      ? 'This is the first turn. Greet the user in one short sentence and ask the first question about the task.'
      : 'React to the last user message. Ask one follow-up question.';
  const phaseMinutes = minutesLeft(input.now, input.phaseEndsAt);
  const phaseTime =
    phaseMinutes > 0 ? `${phaseMinutes} minutes left in the phase.` : 'The phase time is up.';
  const sessionTime = `${minutesLeft(input.now, input.deadlineAt)} minutes left in the session.`;
  return [task, `Phase: ${input.phase.name}.`, phaseTime, sessionTime].join(' ');
}

function minutesLeft(now: number, until: number): number {
  return Math.max(0, Math.ceil((until - now) / 60_000));
}
