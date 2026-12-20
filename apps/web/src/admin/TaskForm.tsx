import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { api, ApiError, type AdminTask, type Level, type ModesResponse } from '../api';
import { levelLabels } from '../labels';
import {
  emptyTaskForm,
  taskFieldMessages,
  toTaskInput,
  validateTask,
  type TaskField,
  type TaskFormErrors,
  type TaskFormValues,
} from './task-validation';

const LEVELS: Level[] = ['JUNIOR', 'MID', 'SENIOR'];
const MAX_TOPICS = 10;
const MIN_REQUIREMENTS = 3;
const MAX_REQUIREMENTS = 4;

const messages = {
  saveFailed: 'Nie udało się zapisać zadania. Spróbuj ponownie.',
  notFound: 'Tego zadania już nie ma. Zamknij formularz i odśwież listę.',
};

interface TaskFormProps {
  /** The task to edit, or null for a new task. */
  task: AdminTask | null;
  modes: ModesResponse['modes'];
  onSaved: () => void;
  onCancel: () => void;
}

/** Task form of artboard "4. Panel admina" (spec 002, "User interface"). Errors appear next to the field. */
export function TaskForm({ task, modes, onSaved, onCancel }: TaskFormProps) {
  const id = useId();
  const [values, setValues] = useState<TaskFormValues>(() => (task ? formValuesOf(task) : emptyTaskForm()));
  const [errors, setErrors] = useState<TaskFormErrors & { form?: string }>({});
  const [sending, setSending] = useState(false);
  const title = task ? 'Edytuj zadanie' : 'Nowe zadanie';

  const set = <K extends TaskField>(field: K, value: TaskFormValues[K]) => setValues({ ...values, [field]: value });
  const errorId = (field: TaskField) => (errors[field] ? `${id}-${field}-error` : undefined);

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const found = validateTask(values);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setSending(true);
    try {
      const input = toTaskInput(values);
      if (task) await api.updateTask(task.id, input);
      else await api.createTask(input);
      onSaved();
    } catch (error) {
      setErrors(errorsFromApi(error));
      setSending(false);
    }
  }

  return (
    <div className="fixed inset-0 z-10 flex items-start justify-center overflow-y-auto bg-slate-900/40 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        className="my-4 w-full max-w-2xl rounded-lg bg-white p-5 shadow-lg sm:p-6"
      >
        <h2 id={`${id}-title`} className="text-lg font-semibold">
          {title}
        </h2>
        <form noValidate onSubmit={(event) => void submit(event)} className="mt-4 flex flex-col gap-4">
          <Field label="Tytuł" id={`${id}-title-input`} error={errors.title} errorId={errorId('title')}>
            <input
              id={`${id}-title-input`}
              value={values.title}
              onChange={(event) => set('title', event.target.value)}
              aria-invalid={Boolean(errors.title)}
              aria-describedby={errorId('title')}
              className={inputClass(errors.title)}
            />
          </Field>
          <Field label="Treść" id={`${id}-text-input`} error={errors.text} errorId={errorId('text')}>
            <textarea
              id={`${id}-text-input`}
              rows={4}
              value={values.text}
              onChange={(event) => set('text', event.target.value)}
              aria-invalid={Boolean(errors.text)}
              aria-describedby={errorId('text')}
              className={inputClass(errors.text)}
            />
          </Field>

          <Group legend="Tryby" error={errors.modes} errorId={errorId('modes')}>
            <div className="flex flex-wrap gap-3">
              {modes.map((mode) => (
                <label key={mode.key} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={values.modes.includes(mode.key)}
                    onChange={(event) =>
                      set(
                        'modes',
                        event.target.checked
                          ? [...values.modes, mode.key]
                          : values.modes.filter((key) => key !== mode.key),
                      )
                    }
                  />
                  {mode.name}
                </label>
              ))}
            </div>
          </Group>

          <Group legend="Poziom" error={errors.level} errorId={errorId('level')}>
            <div className="flex flex-wrap gap-3">
              {LEVELS.map((level) => (
                <label key={level} className="flex items-center gap-2 text-sm">
                  <input
                    type="radio"
                    name={`${id}-level`}
                    checked={values.level === level}
                    onChange={() => set('level', level)}
                  />
                  {levelLabels[level]}
                </label>
              ))}
            </div>
          </Group>

          <TextList
            legend="Oczekiwane tematy"
            itemLabel="Temat"
            addLabel="Dodaj temat"
            removeLabel="Usuń temat"
            items={values.expectedTopics}
            min={1}
            max={MAX_TOPICS}
            error={errors.expectedTopics}
            errorId={errorId('expectedTopics')}
            onChange={(items) => set('expectedTopics', items)}
          />
          <TextList
            legend="Planowane wymagania"
            itemLabel="Wymaganie"
            addLabel="Dodaj wymaganie"
            removeLabel="Usuń wymaganie"
            items={values.plannedRequirements}
            min={MIN_REQUIREMENTS}
            max={MAX_REQUIREMENTS}
            error={errors.plannedRequirements}
            errorId={errorId('plannedRequirements')}
            onChange={(items) => set('plannedRequirements', items)}
          />

          {errors.form && (
            <p role="alert" className="text-sm text-red-600">
              {errors.form}
            </p>
          )}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={onCancel}
              disabled={sending}
              className="rounded-md border border-slate-300 px-4 py-2 text-sm font-medium hover:bg-slate-100 disabled:opacity-60"
            >
              Anuluj
            </button>
            <button
              type="submit"
              disabled={sending}
              className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
            >
              Zapisz
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function formValuesOf(task: AdminTask): TaskFormValues {
  return {
    title: task.title,
    text: task.text,
    modes: task.modes,
    level: task.level,
    expectedTopics: task.expectedTopics,
    plannedRequirements: task.plannedRequirements,
  };
}

/** Turns a 400 from the api into Polish messages next to the fields. */
function errorsFromApi(error: unknown): TaskFormErrors & { form?: string } {
  if (error instanceof ApiError && error.status === 404) return { form: messages.notFound };
  if (!(error instanceof ApiError) || error.status !== 400 || !error.body?.details?.length) {
    return { form: messages.saveFailed };
  }
  const errors: TaskFormErrors & { form?: string } = {};
  for (const { field } of error.body.details) {
    if (field in taskFieldMessages) errors[field as TaskField] = taskFieldMessages[field as TaskField];
    else errors.form = messages.saveFailed;
  }
  return errors;
}

function inputClass(error: string | undefined): string {
  return `w-full rounded-md border px-3 py-2 text-sm ${error ? 'border-red-500' : 'border-slate-300'}`;
}

function ErrorText({ id, text }: { id: string | undefined; text: string | undefined }) {
  if (!text) return null;
  return (
    <p id={id} className="mt-1 text-sm text-red-600">
      {text}
    </p>
  );
}

function Field(props: { label: string; id: string; error?: string; errorId?: string; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={props.id} className="mb-1 block text-sm font-semibold text-slate-700">
        {props.label}
      </label>
      {props.children}
      <ErrorText id={props.errorId} text={props.error} />
    </div>
  );
}

function Group(props: { legend: string; error?: string; errorId?: string; children: ReactNode }) {
  return (
    <fieldset aria-describedby={props.errorId}>
      <legend className="mb-1 text-sm font-semibold text-slate-700">{props.legend}</legend>
      {props.children}
      <ErrorText id={props.errorId} text={props.error} />
    </fieldset>
  );
}

interface TextListProps {
  legend: string;
  itemLabel: string;
  addLabel: string;
  removeLabel: string;
  items: string[];
  min: number;
  max: number;
  error?: string;
  errorId?: string;
  onChange: (items: string[]) => void;
}

/** A list of text fields with add and remove, kept between `min` and `max` items. */
function TextList(props: TextListProps) {
  const { items, onChange } = props;
  return (
    <Group legend={props.legend} error={props.error} errorId={props.errorId}>
      <ol className="flex flex-col gap-2">
        {items.map((item, index) => (
          <li key={index} className="flex gap-2">
            <input
              aria-label={`${props.itemLabel} ${index + 1}`}
              value={item}
              onChange={(event) => onChange(items.map((old, at) => (at === index ? event.target.value : old)))}
              className={inputClass(props.error)}
            />
            <button
              type="button"
              aria-label={`${props.removeLabel} ${index + 1}`}
              disabled={items.length <= props.min}
              onClick={() => onChange(items.filter((_, at) => at !== index))}
              className="rounded-md border border-slate-300 px-3 text-sm hover:bg-slate-100 disabled:opacity-40"
            >
              Usuń
            </button>
          </li>
        ))}
      </ol>
      <button
        type="button"
        disabled={items.length >= props.max}
        onClick={() => onChange([...items, ''])}
        className="mt-2 rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium hover:bg-slate-100 disabled:opacity-40"
      >
        {props.addLabel}
      </button>
    </Group>
  );
}
