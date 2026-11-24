/**
 * Mode and phase definitions (spec 002/R1, architecture.md "Definitions in code").
 * They have no database tables. The database stores only their keys.
 * Change DEFINITION_VERSION whenever a definition changes: a session stores it.
 */

export const DEFINITION_VERSION = '2026-11-24.2';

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

export const PRODUCT_SENSE_PHASE: PhaseDefinition = {
  key: 'product_sense',
  name: 'Product sense',
  goal:
    'Understand the product problem: who the users are, which problem of theirs matters most, what goal the product has, which features solve the problem, and how success is measured.',
  promptPart:
    'Ask who the users are and which of their problems matters most. Ask why the user chose this problem, what the goal is and which features follow from it. Ask for success metrics and how they would be measured. Do not ask about screens or technical design yet.',
  criteria: [
    { key: 'user_understanding', name: 'Zrozumienie użytkownika' },
    { key: 'problem_definition', name: 'Definicja problemu' },
    { key: 'success_metrics', name: 'Metryki sukcesu' },
  ],
  palette: [
    { type: 'user', label: 'Użytkownik' },
    { type: 'problem', label: 'Problem' },
    { type: 'goal', label: 'Cel' },
    { type: 'metric', label: 'Metryka' },
    { type: 'feature', label: 'Funkcja' },
  ],
  timeLimitSeconds: PHASE_TIME_LIMIT_SECONDS,
};

export const UI_PHASE: PhaseDefinition = {
  key: 'ui',
  name: 'Projekt interfejsu',
  goal:
    'Design the main user flow as screens: each screen with a title and an ordered list of blocks (map, legend, button, text, list), and the navigation between screens. No pixel-level design.',
  promptPart:
    'Ask how the user goes through the main flow, which screen comes first and what each screen must show. Ask about missing steps, dead ends and what could be simpler. Do not ask about colours, fonts or pixel details.',
  criteria: [
    { key: 'flow_completeness', name: 'Kompletność przepływu' },
    { key: 'interface_simplicity', name: 'Prostota interfejsu' },
  ],
  palette: [{ type: 'screen', label: 'Ekran' }],
  timeLimitSeconds: PHASE_TIME_LIMIT_SECONDS,
};

/** Modes and their phases in order (product.md, "Interview modes"). */
export const MODES: readonly ModeDefinition[] = [
  {
    key: 'PRODUCT_DECOMPOSITION',
    name: 'Product Decomposition',
    phases: [PRODUCT_SENSE_PHASE, UI_PHASE, SYSTEM_DESIGN_PHASE],
  },
  { key: 'PRODUCT_SENSE', name: 'Product Sense', phases: [PRODUCT_SENSE_PHASE] },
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
