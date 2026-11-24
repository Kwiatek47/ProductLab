import { PhaseDefinition } from '../catalog/definitions';

/** Why the agent takes a turn. T06 adds the board change, T07 the timers. */
export type TurnTrigger = 'start' | 'user-message';

export interface PlanInput {
  trigger: TurnTrigger;
  phase: PhaseDefinition;
  /** Times in milliseconds since the Unix epoch. */
  now: number;
  phaseEndsAt: number;
  deadlineAt: number;
  /** Text of a planned requirement released in this turn (spec 005/R11). */
  newRequirement?: string;
  /** Expected topics of the task the user has not covered yet. */
  uncoveredTopics?: readonly string[];
}

/**
 * The interview plan gives the interviewer one hint per turn (spec 005/R6).
 * It names the phase and the time left, and then either the new requirement
 * to give in this turn or the expected topics not covered yet.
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
  return [task, focus(input), `Phase: ${input.phase.name}.`, phaseTime, sessionTime].filter(Boolean).join(' ');
}

/** The one extra instruction of the turn: a new requirement first, else the topics. */
function focus(input: PlanInput): string {
  if (input.newRequirement) {
    return `Then give the candidate this new requirement: "${input.newRequirement}". Say that it is now in the list next to the board, and ask how it changes their solution.`;
  }
  if (!input.uncoveredTopics) return '';
  return input.uncoveredTopics.length > 0
    ? `Topics not covered yet: ${input.uncoveredTopics.join('; ')}. When it fits, steer the conversation toward one of them.`
    : 'All expected topics are covered. Ask deeper questions about the solution.';
}

function minutesLeft(now: number, until: number): number {
  return Math.max(0, Math.ceil((until - now) / 60_000));
}
