import type { Language, Level, OwnTaskStatus } from './api';

/** Polish labels of values from the API. The UI is in Polish (product.md, "Language"). */
export const levelLabels: Record<Level, string> = { JUNIOR: 'Junior', MID: 'Mid', SENIOR: 'Senior' };

export const languageLabels: Record<Language, string> = { PL: 'polski', EN: 'angielski' };

/** The user's own status of a task (spec 002/R5). */
export const ownTaskStatusLabels: Record<OwnTaskStatus, string> = {
  NEW: 'Nowe',
  TRIED: 'Próbowane',
  SOLVED: 'Rozwiązane',
};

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
