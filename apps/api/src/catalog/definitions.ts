/**
 * Mode and phase definitions (spec 002/R1, architecture.md "Definitions in code").
 * They have no database tables. The database stores only their keys.
 * Change DEFINITION_VERSION whenever a definition changes: a session stores it.
 */

export const DEFINITION_VERSION = '2026-11-24.1';

export const LEVELS = ['JUNIOR', 'MID', 'SENIOR'] as const;
export type LevelKey = (typeof LEVELS)[number];

/** Every phase has a time limit of 15 minutes (product.md, "Time"). */
export const PHASE_TIME_LIMIT_SECONDS = 15 * 60;

export interface CriterionDefinition {
  key: string;
  /** Polish name shown to the user. */
  name: string;
}

export interface PaletteElement {
  type: string;
  /** Polish label shown on the board palette. */
  label: string;
}

export interface PhaseDefinition {
  key: string;
  /** Polish name shown to the user. */
  name: string;
  /** What the user must achieve in the phase. For the interviewer. */
  goal: string;
  /** The part of the interviewer instructions that belongs to this phase. */
  promptPart: string;
  criteria: CriterionDefinition[];
  palette: PaletteElement[];
  timeLimitSeconds: number;
}

export interface ModeDefinition {
  key: string;
  name: string;
  /** Phases in the order they run. */
  phases: PhaseDefinition[];
}

export const SYSTEM_DESIGN_PHASE: PhaseDefinition = {
  key: 'system_design',
  name: 'Projekt systemu',
  goal:
    'Design the system for the task: components and their responsibilities, the data flow between them, storage, and how the system scales.',
  promptPart:
    'Ask about components and their responsibilities, data flow, storage choices, bottlenecks and scaling. Ask why the user chose a component. React to new requirements by asking how the design changes.',
  criteria: [
    { key: 'components_responsibilities', name: 'Komponenty i odpowiedzialności' },
    { key: 'scaling', name: 'Skalowanie' },
    { key: 'requirement_reaction', name: 'Reakcja na nowe wymagania' },
  ],
  palette: [
    { type: 'client', label: 'Klient' },
    { type: 'service', label: 'Serwis' },
    { type: 'db', label: 'Baza danych' },
    { type: 'cache', label: 'Cache' },
    { type: 'queue', label: 'Kolejka' },
  ],
  timeLimitSeconds: PHASE_TIME_LIMIT_SECONDS,
};

/** Iteration 1 has only System Design (product.md, "Delivery plan"). T14 adds the other modes. */
export const MODES: readonly ModeDefinition[] = [
  { key: 'SYSTEM_DESIGN', name: 'System Design', phases: [SYSTEM_DESIGN_PHASE] },
];

export function findMode(key: string): ModeDefinition | undefined {
  return MODES.find((mode) => mode.key === key);
}

export function findPhase(key: string): PhaseDefinition | undefined {
  return MODES.flatMap((mode) => mode.phases).find((phase) => phase.key === key);
}

/** The session limit is the sum of the phase limits. */
export function totalSeconds(mode: ModeDefinition): number {
  return mode.phases.reduce((sum, phase) => sum + phase.timeLimitSeconds, 0);
}
