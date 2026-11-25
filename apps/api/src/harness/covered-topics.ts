/**
 * Covered topics of the interview plan (spec 005/R6). The interviewer reports
 * `coveredTopics` each turn. Only the task's expected topics count, so a
 * reworded topic does not grow the list.
 */

/** The expected topics named in `reported`, in the task order. */
export function coveredExpectedTopics(expected: readonly string[], reported: readonly string[]): string[] {
  const named = new Set(reported.map(normalize));
  return expected.filter((topic) => named.has(normalize(topic)));
}

/** The expected topics not in `covered`, in the task order. */
export function uncoveredTopics(expected: readonly string[], covered: readonly string[]): string[] {
  const done = new Set(covered.map(normalize));
  return expected.filter((topic) => !done.has(normalize(topic)));
}

function normalize(topic: string): string {
  return topic.trim().toLowerCase();
}
