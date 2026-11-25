import { PhaseDefinition } from '../catalog/definitions';

/**
 * Why the agent takes a turn (spec 005/R7). `phase-start` follows the user's
 * accept of a phase change (spec 005/R14).
 */
export type TurnTrigger = 'start' | 'user-message' | 'phase-start' | 'board-change' | 'silence' | 'phase-timer';

/** Turns the user caused. Every other trigger is an own-initiative turn of the agent. */
const USER_TRIGGERS: ReadonlySet<TurnTrigger> = new Set<TurnTrigger>(['start', 'user-message', 'phase-start']);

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
  /** Name of the next phase, when this turn proposes it because the phase time is up (spec 005/R13). */
  proposedPhase?: string;
  /**
   * Name of the next phase, when the interviewer may request it now with
   * `requestPhaseChange` (spec 005/R13): not in the last phase, not while a
   * proposal waits, not in the pause after a decline.
   */
  nextPhase?: string;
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
  return [task, focus(input), proposal(input) || whenDone(input), `Phase: ${input.phase.name}.`, phaseTime, sessionTime]
    .filter(Boolean)
    .join(' ');
}

/** Code decides the proposal; the interviewer only announces it (architecture.md, "Agent harness"). */
function proposal(input: PlanInput): string {
  return input.proposedPhase
    ? `The phase time is up. Tell the candidate in one short sentence that you propose moving to the next phase, ${input.proposedPhase}, and that they confirm it with the button on the screen.`
    : '';
}

/**
 * What to do when the candidate says the phase is done (T24: without this line
 * the real model kept asking questions and never set requestPhaseChange).
 */
function whenDone(input: PlanInput): string {
  if (input.trigger !== 'user-message') return '';
  return input.nextPhase
    ? `If the candidate says they are done with this phase or asks to move on, set "requestPhaseChange" to true, ask no new question, and say in one short sentence that you propose moving to the next phase, ${input.nextPhase}, and that they confirm it with the button on the screen.`
    : 'If the candidate says they are done, ask no new question and tell them in one short sentence that they can end the session with the "Zakończ" button.';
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
  'phase-start':
    'A new phase starts now. Say in one short sentence what this phase is about and ask its first question. Build on the boards of the earlier phases.',
  silence:
    'The user sent no message and made no board change for 60 seconds. Do not repeat your last question. Give a small hint or ask a narrower question that helps them continue.',
  'phase-timer': 'The time of this phase is up.',
};

function minutesLeft(now: number, until: number): number {
  return Math.max(0, Math.ceil((until - now) / 60_000));
}
