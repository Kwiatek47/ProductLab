/** A planned requirement of the session (spec 003/R4), released or not. */
export interface PlannedRequirement {
  id: string;
  text: string;
  released: boolean;
}

export interface ReleaseInput {
  /** Times in milliseconds since the Unix epoch. */
  now: number;
  startedAt: number;
  deadlineAt: number;
  /** Number of messages the user sent in the session. */
  userMessages: number;
  /** All planned requirements of the session, in a stable order. */
  requirements: readonly PlannedRequirement[];
}

/** The user must have sent this many messages before a release (spec 005/R11, proposed). */
export const MIN_USER_MESSAGES_FOR_RELEASE = 2;

/**
 * The requirement to release in this agent turn, or undefined (spec 005/R11).
 * Requirement k of n is due once k / (n + 1) of the session time has passed
 * and the user sent at least 2 messages. At most one is released per turn.
 */
export function dueRequirement(input: ReleaseInput): { id: string; text: string } | undefined {
  const total = input.requirements.length;
  const next = input.requirements.find((requirement) => !requirement.released);
  if (!next || input.userMessages < MIN_USER_MESSAGES_FOR_RELEASE) return undefined;
  const k = input.requirements.filter((requirement) => requirement.released).length + 1;
  // Multiply first: k * span / (n + 1) stays exact for whole milliseconds.
  const threshold = input.startedAt + (k * (input.deadlineAt - input.startedAt)) / (total + 1);
  if (input.now < threshold) return undefined;
  return { id: next.id, text: next.text };
}
