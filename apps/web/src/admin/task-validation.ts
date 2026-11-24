import type { Level, TaskInput } from '../api';

/** What the task form holds. `level` is empty until the admin picks one. */
export interface TaskFormValues {
  title: string;
  text: string;
  modes: string[];
  level: Level | '';
  expectedTopics: string[];
  plannedRequirements: string[];
}

export type TaskField = keyof TaskFormValues;
export type TaskFormErrors = Partial<Record<TaskField, string>>;

/** Polish message per field. The rules are spec 002/R3, as in docs/api.md. */
export const taskFieldMessages: Record<TaskField, string> = {
  title: 'Tytuł musi mieć od 3 do 120 znaków.',
  text: 'Treść musi mieć od 10 do 2000 znaków.',
  modes: 'Wybierz co najmniej jeden tryb.',
  level: 'Wybierz poziom.',
  expectedTopics: 'Podaj od 1 do 10 tematów, każdy do 100 znaków.',
  plannedRequirements: 'Podaj 3 lub 4 wymagania, każde od 10 do 300 znaków.',
};

export function emptyTaskForm(): TaskFormValues {
  return { title: '', text: '', modes: [], level: '', expectedTopics: [''], plannedRequirements: ['', '', ''] };
}

const lengthBetween = (value: string, min: number, max: number) => {
  const length = value.trim().length;
  return length >= min && length <= max;
};

const listOf = (items: string[], minItems: number, maxItems: number, min: number, max: number) =>
  items.length >= minItems && items.length <= maxItems && items.every((item) => lengthBetween(item, min, max));

/** Checks the form before it is sent. Returns one message per bad field. */
export function validateTask(values: TaskFormValues): TaskFormErrors {
  const valid: Record<TaskField, boolean> = {
    title: lengthBetween(values.title, 3, 120),
    text: lengthBetween(values.text, 10, 2000),
    modes: values.modes.length > 0,
    level: values.level !== '',
    expectedTopics: listOf(values.expectedTopics, 1, 10, 1, 100),
    plannedRequirements: listOf(values.plannedRequirements, 3, 4, 10, 300),
  };
  const errors: TaskFormErrors = {};
  for (const field of Object.keys(valid) as TaskField[]) {
    if (!valid[field]) errors[field] = taskFieldMessages[field];
  }
  return errors;
}

/** The request body of a valid form, with trimmed texts. */
export function toTaskInput(values: TaskFormValues): TaskInput {
  return {
    title: values.title.trim(),
    text: values.text.trim(),
    modes: values.modes,
    level: values.level as Level,
    expectedTopics: values.expectedTopics.map((topic) => topic.trim()),
    plannedRequirements: values.plannedRequirements.map((requirement) => requirement.trim()),
  };
}
