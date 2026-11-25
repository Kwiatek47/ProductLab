import { fireEvent, screen, within } from '@testing-library/react';
import { afterEach, vi } from 'vitest';
import { jsonResponse, testUser } from '../test-helpers';
import { AVAILABLE_URL, page, postedBody, renderHome, stubHome, testTasks, twoModes } from './home-test-helpers';

afterEach(() => {
  vi.unstubAllGlobals();
});

async function openTask(name: string) {
  fireEvent.click(await screen.findByRole('button', { name }));
  return screen.getByRole('dialog');
}

describe('Task dialog (spec 003/R2, UI)', () => {
  it('shows the title, level, own status, text and only the modes of the task with phases and time', async () => {
    stubHome({ 'GET /api/modes': () => jsonResponse(200, twoModes) });
    renderHome();

    const dialog = await openTask('1. Skracacz linków');

    expect(within(dialog).getByText('Junior · Rozwiązane')).toBeInTheDocument();
    expect(within(dialog).getByText('Zaprojektuj: Skracacz linków.')).toBeInTheDocument();
    expect(within(dialog).getByRole('radio', { name: /System Design/ })).toBeChecked();
    expect(within(dialog).getByText('Projekt systemu · 15 min')).toBeInTheDocument();
    expect(within(dialog).queryByRole('radio', { name: /Product Sense/ })).not.toBeInTheDocument();
  });

  it('"Rozpocznij sesję" creates the session on the task with the chosen mode and its level, and opens it', async () => {
    const fetch = stubHome({ 'POST /api/sessions': () => jsonResponse(201, { id: 'new-session' }) });
    renderHome();

    const dialog = await openTask('2. Czat dla zespołów');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Rozpocznij sesję' }));

    expect(await screen.findByText('Sesja new-session')).toBeInTheDocument();
    expect(postedBody(fetch)).toEqual({
      mode: 'SYSTEM_DESIGN',
      level: 'SENIOR',
      taskId: 'task-2',
      language: 'PL',
      liveNotes: true,
    });
  });

  it('lets the user choose between the modes of a task with two modes', async () => {
    const twoModeTask = { ...testTasks[2]!, modes: ['SYSTEM_DESIGN', 'PRODUCT_SENSE'] };
    const fetch = stubHome({
      'GET /api/modes': () => jsonResponse(200, twoModes),
      [AVAILABLE_URL]: () => jsonResponse(200, page([twoModeTask])),
      'POST /api/sessions': () => jsonResponse(201, { id: 'new-session' }),
    });
    renderHome();

    const dialog = await openTask('3. Rezerwacja wizyt');
    fireEvent.click(within(dialog).getByRole('radio', { name: /Product Sense/ }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Rozpocznij sesję' }));

    await screen.findByText('Sesja new-session');
    expect(postedBody(fetch)).toEqual({
      mode: 'PRODUCT_SENSE',
      level: 'MID',
      taskId: 'task-3',
      language: 'PL',
      liveNotes: true,
    });
  });

  it("shows the language with the user's default language chosen, and live notes on (spec 003/R6)", async () => {
    stubHome();
    renderHome({ ...testUser, defaultLanguage: 'EN' });

    const dialog = await openTask('1. Skracacz linków');

    const language = within(dialog).getByRole('group', { name: 'Język rozmowy' });
    expect(within(language).getByRole('radio', { name: 'angielski' })).toBeChecked();
    expect(within(language).getByRole('radio', { name: 'polski' })).not.toBeChecked();
    const notes = within(dialog).getByRole('group', { name: 'Notatki na żywo' });
    expect(within(notes).getByRole('switch', { name: 'Pokazuj notatki na żywo' })).toBeChecked();
  });

  it('creates the session with the chosen language and live notes off (spec 003/A10)', async () => {
    const fetch = stubHome({ 'POST /api/sessions': () => jsonResponse(201, { id: 'new-session' }) });
    renderHome();

    const dialog = await openTask('2. Czat dla zespołów');
    fireEvent.click(within(dialog).getByRole('radio', { name: 'angielski' }));
    fireEvent.click(within(dialog).getByRole('switch', { name: 'Pokazuj notatki na żywo' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Rozpocznij sesję' }));

    await screen.findByText('Sesja new-session');
    expect(postedBody(fetch)).toEqual({
      mode: 'SYSTEM_DESIGN',
      level: 'SENIOR',
      taskId: 'task-2',
      language: 'EN',
      liveNotes: false,
    });
  });

  it('selects the first mode the app knows when the first mode of the task is not in GET /api/modes', async () => {
    const task = { ...testTasks[2]!, modes: ['PRODUCT_SENSE', 'SYSTEM_DESIGN'] };
    stubHome({ [AVAILABLE_URL]: () => jsonResponse(200, page([task])) });
    renderHome();

    const dialog = await openTask('3. Rezerwacja wizyt');

    expect(within(dialog).getByRole('radio', { name: /System Design/ })).toBeChecked();
    expect(within(dialog).getByRole('button', { name: 'Rozpocznij sesję' })).toBeEnabled();
  });

  it('shows the generic error for a 400 that is not about the mode', async () => {
    stubHome({
      'POST /api/sessions': () => jsonResponse(400, { statusCode: 400, message: 'Validation failed', details: [] }),
    });
    renderHome();

    const dialog = await openTask('1. Skracacz linków');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Rozpocznij sesję' }));

    expect(await within(dialog).findByText('Coś poszło nie tak. Spróbuj ponownie.')).toBeInTheDocument();
  });

  it('says the task does not support the mode when the API answers that 400', async () => {
    stubHome({
      'POST /api/sessions': () =>
        jsonResponse(400, { statusCode: 400, message: 'The task does not support this mode' }),
    });
    renderHome();

    const dialog = await openTask('1. Skracacz linków');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Rozpocznij sesję' }));

    expect(await within(dialog).findByText('To zadanie nie obsługuje wybranego trybu.')).toBeInTheDocument();
  });

  it('opens the active session when the create answers 409', async () => {
    stubHome({
      'POST /api/sessions': () => jsonResponse(409, { statusCode: 409, message: 'x', activeSessionId: 'active-1' }),
    });
    renderHome();

    const dialog = await openTask('1. Skracacz linków');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Rozpocznij sesję' }));

    expect(await screen.findByText('Sesja active-1')).toBeInTheDocument();
  });

  it('shows a message in the dialog when the task is no longer available (404)', async () => {
    stubHome({ 'POST /api/sessions': () => jsonResponse(404, { statusCode: 404, message: 'Task not found' }) });
    renderHome();

    const dialog = await openTask('1. Skracacz linków');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Rozpocznij sesję' }));

    expect(await within(dialog).findByText('To zadanie nie jest już dostępne. Odśwież listę.')).toBeInTheDocument();
  });

  it('"Anuluj" and Escape close the dialog without a request', async () => {
    const fetch = stubHome();
    renderHome();

    const dialog = await openTask('1. Skracacz linków');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Anuluj' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await openTask('2. Czat dla zespołów');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(fetch.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false);
  });
});
