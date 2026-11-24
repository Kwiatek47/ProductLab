import { emptyTaskForm, toTaskInput, validateTask, type TaskFormValues } from './task-validation';

const valid: TaskFormValues = {
  title: 'Skracacz linków',
  text: 'Zaprojektuj serwis skracający linki.',
  modes: ['SYSTEM_DESIGN'],
  level: 'MID',
  expectedTopics: ['cache'],
  plannedRequirements: [
    'Linki wygasają po 30 dniach.',
    'Użytkownik widzi liczbę kliknięć.',
    'Firma chce własne aliasy linków.',
  ],
};

describe('validateTask', () => {
  it('accepts a valid task', () => {
    expect(validateTask(valid)).toEqual({});
  });

  it('gives one Polish message per bad field', () => {
    expect(
      validateTask({
        title: ' ab ',
        text: 'krótki',
        modes: [],
        level: '',
        expectedTopics: [],
        plannedRequirements: ['Linki wygasają po 30 dniach.', 'Użytkownik widzi liczbę kliknięć.'],
      }),
    ).toEqual({
      title: 'Tytuł musi mieć od 3 do 120 znaków.',
      text: 'Treść musi mieć od 10 do 2000 znaków.',
      modes: 'Wybierz co najmniej jeden tryb.',
      level: 'Wybierz poziom.',
      expectedTopics: 'Podaj od 1 do 10 tematów, każdy do 100 znaków.',
      plannedRequirements: 'Podaj 3 lub 4 wymagania, każde od 10 do 300 znaków.',
    });
  });

  it.each([
    ['a title of 121 characters', { title: 'x'.repeat(121) }, 'title'],
    ['a text of 2001 characters', { text: 'x'.repeat(2001) }, 'text'],
    ['an empty topic', { expectedTopics: ['cache', '  '] }, 'expectedTopics'],
    ['11 topics', { expectedTopics: Array.from({ length: 11 }, (_, index) => `temat ${index}`) }, 'expectedTopics'],
    ['a topic of 101 characters', { expectedTopics: ['x'.repeat(101)] }, 'expectedTopics'],
    ['5 requirements', { plannedRequirements: [...valid.plannedRequirements, 'Czwarte wymaganie.', 'Piąte wymaganie.'] }, 'plannedRequirements'],
    ['a requirement of 9 characters', { plannedRequirements: ['123456789', ...valid.plannedRequirements.slice(1)] }, 'plannedRequirements'],
    ['a requirement of 301 characters', { plannedRequirements: ['x'.repeat(301), ...valid.plannedRequirements.slice(1)] }, 'plannedRequirements'],
  ])('rejects %s', (_case, change, field) => {
    expect(Object.keys(validateTask({ ...valid, ...change }))).toEqual([field]);
  });

  it('starts a new form with 1 empty topic and 3 empty requirements', () => {
    expect(emptyTaskForm()).toEqual({
      title: '',
      text: '',
      modes: [],
      level: '',
      expectedTopics: [''],
      plannedRequirements: ['', '', ''],
    });
  });
});

describe('toTaskInput', () => {
  it('trims the texts', () => {
    expect(
      toTaskInput({ ...valid, title: '  Skracacz linków ', expectedTopics: [' cache '], plannedRequirements: valid.plannedRequirements.map((text) => ` ${text} `) }),
    ).toEqual(valid);
  });
});
