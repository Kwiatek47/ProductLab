import { PhaseDefinition } from '../catalog/definitions';

/** Why the agent takes a turn. T07 adds the timers. */
export type TurnTrigger = 'start' | 'user-message' | 'board-change';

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
  // A turn that gives a new requirement must speak, also on a board change (spec 005/R11).
  const task =
    input.trigger === 'board-change' && input.newRequirement
      ? 'The user changed the board and sent no message since your last turn. Comment on the change in one short sentence.'
      : turnTasks[input.trigger];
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

const turnTasks: Record<TurnTrigger, string> = {
  start: 'This is the first turn. Greet the user in one short sentence and ask the first question about the task.',
  'user-message': 'React to the last user message. Ask one follow-up question.',
  'board-change':
    'The user changed the board and sent no message since your last turn. If a change is worth a question, ask one short question about it. If not, return an empty "say".',
};

function minutesLeft(now: number, until: number): number {
  return Math.max(0, Math.ceil((until - now) / 60_000));
}
