/** One stored result of the user (spec 007/R5), as progress reads it. */
export interface ProgressResult {
  sessionId: string;
  overallScore: number;
  /** The result date. */
  createdAt: Date;
  /** Criterion scores in the order of the definitions. */
  criteria: { key: string; name: string; score: number }[];
}

/** Response of GET /api/progress (spec 008/R4). */
export interface Progress {
  /** COMPLETED sessions, that is sessions with a result. */
  sessions: number;
  /** Average overall score, rounded; null without a result. */
  averageScore: number | null;
  /** Last overall score minus the first one; null without a result. */
  scoreChange: number | null;
  /** Active tasks with at least one COMPLETED session of the user. */
  solvedTasks: number;
  activeTasks: number;
  /** One list per criterion, in the order the criteria first appear. */
  criteria: { key: string; name: string; scores: { sessionId: string; date: string; score: number }[] }[];
}

export function calculateProgress(
  results: readonly ProgressResult[],
  tasks: { solvedTasks: number; activeTasks: number },
): Progress {
  const ordered = [...results].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  const first = ordered[0];
  const last = ordered[ordered.length - 1];
  const total = ordered.reduce((sum, item) => sum + item.overallScore, 0);

  const criteria = new Map<string, Progress['criteria'][number]>();
  for (const item of ordered) {
    for (const { key, name, score } of item.criteria) {
      const criterion = criteria.get(key) ?? { key, name, scores: [] };
      // The newest stored name wins, so a renamed criterion shows its current name.
      criterion.name = name;
      criterion.scores.push({ sessionId: item.sessionId, date: item.createdAt.toISOString(), score });
      criteria.set(key, criterion);
    }
  }

  return {
    sessions: ordered.length,
    averageScore: ordered.length > 0 ? Math.round(total / ordered.length) : null,
    scoreChange: first && last ? last.overallScore - first.overallScore : null,
    solvedTasks: tasks.solvedTasks,
    activeTasks: tasks.activeTasks,
    criteria: [...criteria.values()],
  };
}
