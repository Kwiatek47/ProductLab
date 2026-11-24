import { PhaseDefinition } from '../catalog/definitions';

/** Why the agent takes a turn. T07 adds the timers. */
export type TurnTrigger = 'start' | 'user-message' | 'board-change';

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
  const task = turnTasks[input.trigger];
  const phaseMinutes = minutesLeft(input.now, input.phaseEndsAt);
  const phaseTime =
    phaseMinutes > 0 ? `${phaseMinutes} minutes left in the phase.` : 'The phase time is up.';
  const sessionTime = `${minutesLeft(input.now, input.deadlineAt)} minutes left in the session.`;
  return [task, `Phase: ${input.phase.name}.`, phaseTime, sessionTime].join(' ');
}

const turnTasks: Record<TurnTrigger, string> = {
  start: 'This is the first turn. Greet the user in one short sentence and ask the first question about the task.',
  'user-message': 'React to the last user message. Ask one follow-up question.',
  'board-change':
    'The user changed the board and sent no message since your last turn. If a change is worth a question, ask one short question about it. If not, return an empty "say".',
};

function minutesLeft(now: number, until: number): number {
  return Math.max(0, Math.ceil((until - now) / 60_000));
}
