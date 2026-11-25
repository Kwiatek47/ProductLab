import { findPhase, PhaseDefinition } from '../catalog/definitions';
import type { Language, Level } from '../generated/prisma/client';
import { describeBoardContent } from '../harness/board-translator';
import type { LlmRequest } from '../llm/llm.client';
import type { Board } from '../sessions/board';

/**
 * What the evaluator reads of one ended session (spec 007/R2). It has no
 * live notes: the evaluator never sees them (architecture.md, decision log).
 */
export interface EvaluationInput {
  sessionId: string;
  language: Language;
  level: Level;
  /** The task with its hidden notes. */
  task: { title: string; text: string; expectedTopics: string[] };
  /** Texts of the released requirements, in release order. */
  requirements: string[];
  /** The phases that ran, in order, each with its final board and its conversation. */
  phases: {
    key: string;
    board: Board;
    messages: { role: 'USER' | 'AGENT'; text: string }[];
  }[];
}

/** A criterion the answer must score. Criterion keys are unique across all phases. */
export interface ExpectedCriterion {
  phaseKey: string;
  key: string;
  /** Polish name, stored with the score so old results stay readable. */
  name: string;
}

export interface CriterionResult extends ExpectedCriterion {
  score: number;
  justification: string;
}

/** A valid evaluator answer (spec 007/R3), in the order of the definitions. */
export interface EvaluatorAnswer {
  criteria: CriterionResult[];
  strengths: string[];
  improvements: string[];
}

/** The result lists exactly this many strengths and things to improve (product.md, "Result"). */
export const LIST_LENGTH = 3;

const languageNames = { PL: 'Polish', EN: 'English' } as const;

/** The criteria of the phases that ran (spec 007/R2: a session is scored on the criteria of its phases). */
export function expectedCriteria(input: EvaluationInput): ExpectedCriterion[] {
  return input.phases.flatMap((phase) =>
    phaseDefinition(phase.key).criteria.map((criterion) => ({ phaseKey: phase.key, key: criterion.key, name: criterion.name })),
  );
}

/**
 * JSON Schema of the answer (OpenAI structured output, strict mode). One
 * property per expected criterion, so a strict model cannot skip or add one.
 * Strict mode has no item counts, so parseEvaluatorAnswer checks the lists.
 */
export function evaluatorSchema(criteria: readonly ExpectedCriterion[]): Record<string, unknown> {
  const criterionSchema = {
    type: 'object',
    additionalProperties: false,
    required: ['score', 'justification'],
    properties: {
      score: { type: 'integer', enum: [1, 2, 3, 4, 5] },
      justification: { type: 'string' },
    },
  };
  const textList = { type: 'array', items: { type: 'string' } };
  return {
    type: 'object',
    additionalProperties: false,
    required: ['criteria', 'strengths', 'improvements'],
    properties: {
      criteria: {
        type: 'object',
        additionalProperties: false,
        required: criteria.map((criterion) => criterion.key),
        properties: Object.fromEntries(criteria.map((criterion) => [criterion.key, criterionSchema])),
      },
      strengths: textList,
      improvements: textList,
    },
  };
}

/** The criterion keys an evaluator request expects, read from its schema. The offline and fake clients use it. */
export function criterionKeysOf(request: LlmRequest): string[] {
  const criteria = property(property(request.schema, 'properties'), 'criteria');
  const properties = property(criteria, 'properties');
  return isRecord(properties) ? Object.keys(properties) : [];
}

/**
 * The one evaluator call (spec 007/R2): criteria and goals of the phases that
 * ran, the task with hidden notes, the released requirements, the boards as
 * text, the conversation, level and language. Never the live notes.
 */
export function buildEvaluatorRequest(input: EvaluationInput): LlmRequest {
  const criteria = expectedCriteria(input);
  const language = languageNames[input.language];
  const system = [
    'You evaluate a practice job interview after it ended. You are strict and fair, and you do not try to please the candidate.',
    'Judge only the work of the candidate: their messages and their boards. The questions of the interviewer are not the work of the candidate.',
    `Candidate level: ${input.level}. Expect more from a higher level: a SENIOR answer needs depth, trade-offs and scaling; a JUNIOR answer needs sound basics.`,
    'Score each criterion with an integer from 1 to 5: 1 missing, 2 weak, 3 acceptable, 4 good, 5 excellent.',
    'Give each score a short justification that names concrete parts of the conversation or the board.',
    `Then give exactly ${LIST_LENGTH} strengths and exactly ${LIST_LENGTH} things to improve, each one sentence.`,
    `Write every justification, strength and thing to improve only in ${language}, also when the task or the candidate use another language.`,
    '',
    'Answer with one JSON object:',
    '- "criteria": one entry per criterion key below, each with "score" and "justification".',
    `- "strengths": ${LIST_LENGTH} texts.`,
    `- "improvements": ${LIST_LENGTH} texts.`,
  ].join('\n');

  const sections = [
    `Task title: ${input.task.title}`,
    `Task text: ${input.task.text}`,
    `Hidden notes for the interviewer. Expected topics: ${input.task.expectedTopics.join('; ') || 'none'}.`,
    input.requirements.length > 0
      ? ['New requirements given to the candidate during the session:', ...input.requirements.map((text) => `- ${text}`)].join('\n')
      : 'New requirements given to the candidate during the session: none.',
    ...input.phases.map((phase) => phaseSection(phase, phaseDefinition(phase.key), criteria)),
  ];

  return {
    purpose: 'evaluator',
    language: input.language,
    schemaName: 'session_evaluation',
    schema: evaluatorSchema(criteria),
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: sections.join('\n\n') },
    ],
  };
}

function phaseSection(
  phase: EvaluationInput['phases'][number],
  definition: PhaseDefinition,
  criteria: readonly ExpectedCriterion[],
): string {
  const conversation =
    phase.messages.length === 0
      ? '(no messages)'
      : phase.messages.map((message) => `${message.role === 'USER' ? 'Candidate' : 'Interviewer'}: ${message.text}`).join('\n');
  return [
    `Phase: ${definition.name} (${definition.key}).`,
    `Phase goal: ${definition.goal}`,
    'Criteria of this phase (key: name):',
    ...criteria.filter((criterion) => criterion.phaseKey === phase.key).map((criterion) => `- ${criterion.key}: ${criterion.name}`),
    'Final board of the candidate:',
    describeBoardContent(phase.board),
    'Conversation in this phase:',
    conversation,
  ].join('\n');
}

/** Returns the answer when it matches the schema and the expected criteria (spec 007/R3), else undefined. */
export function parseEvaluatorAnswer(raw: string, criteria: readonly ExpectedCriterion[]): EvaluatorAnswer | undefined {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return undefined;
  }
  if (!isRecord(value) || !isRecord(value.criteria)) return undefined;
  const scored = value.criteria;
  const keys = Object.keys(scored);
  if (keys.length !== criteria.length || !criteria.every((criterion) => keys.includes(criterion.key))) return undefined;

  const results: CriterionResult[] = [];
  for (const criterion of criteria) {
    const entry = scored[criterion.key];
    if (!isRecord(entry)) return undefined;
    const { score, justification } = entry;
    if (typeof score !== 'number' || !Number.isInteger(score) || score < 1 || score > 5) return undefined;
    if (typeof justification !== 'string' || justification.trim() === '') return undefined;
    results.push({ ...criterion, score, justification: justification.trim() });
  }
  const strengths = textList(value.strengths);
  const improvements = textList(value.improvements);
  if (!strengths || !improvements) return undefined;
  return { criteria: results, strengths, improvements };
}

/** Exactly LIST_LENGTH texts that are not empty, trimmed. */
function textList(value: unknown): string[] | undefined {
  if (!Array.isArray(value) || value.length !== LIST_LENGTH) return undefined;
  if (!value.every((item): item is string => typeof item === 'string' && item.trim() !== '')) return undefined;
  return value.map((item) => item.trim());
}

function phaseDefinition(key: string): PhaseDefinition {
  const definition = findPhase(key);
  if (!definition) throw new Error(`Unknown phase ${key}`);
  return definition;
}

function property(value: unknown, key: string): unknown {
  return isRecord(value) ? value[key] : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
