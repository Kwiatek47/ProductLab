import type { Language, Level, OwnTaskStatus, SessionStatus } from './api';

/** Polish labels of values from the API. The UI is in Polish (product.md, "Language"). */
export const levelLabels: Record<Level, string> = { JUNIOR: 'Junior', MID: 'Mid', SENIOR: 'Senior' };

export const languageLabels: Record<Language, string> = { PL: 'polski', EN: 'angielski' };

/** The user's own status of a task (spec 002/R5). */
export const ownTaskStatusLabels: Record<OwnTaskStatus, string> = {
  NEW: 'Nowe',
  TRIED: 'Próbowane',
  SOLVED: 'Rozwiązane',
};

/**
 * Session status labels of the history (spec 008, "User interface"). A
 * COMPLETED session shows its score instead, see `sessionLabel`.
 */
export const sessionStatusLabels: Record<SessionStatus, string> = {
  CREATED: 'Nierozpoczęta',
  IN_PROGRESS: 'W trakcie',
  EVALUATING: 'Oceniamy',
  COMPLETED: 'Oceniona',
  EVALUATION_FAILED: 'Ocena nieudana',
  ABANDONED: 'Porzucona',
};

/** "66/100" for a session with a result, else the status label. */
export function sessionLabel(status: SessionStatus, overallScore: number | null): string {
  return status === 'COMPLETED' && overallScore !== null ? `${overallScore}/100` : sessionStatusLabels[status];
}

/** "24 lis 2026, 13:00" in the browser's time zone. */
export function dateTime(iso: string): string {
  return new Intl.DateTimeFormat('pl-PL', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso));
}

/** Mode names, for screens that have only the mode key. */
export const modeLabels: Record<string, string> = {
  SYSTEM_DESIGN: 'System Design',
  PRODUCT_SENSE: 'Product Sense',
  PRODUCT_DECOMPOSITION: 'Product Decomposition',
};

/** "15 min" for 900 seconds. */
export function minutes(seconds: number): string {
  return `${Math.round(seconds / 60)} min`;
}
