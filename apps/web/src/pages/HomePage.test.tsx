import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, vi } from 'vitest';
import { postedBody, renderHome, stubHome, twoModes } from '../home/home-test-helpers';
import { jsonResponse, testUser } from '../test-helpers';
import { HomePage } from './HomePage';

afterEach(() => {
  vi.unstubAllGlobals();
});

async function openQuickStart() {
  fireEvent.click(await screen.findByRole('tab', { name: 'Szybki start' }));
}

describe('HomePage header', () => {
  it('shows "Panel admina" to an admin, and it opens /admin', async () => {
    stubHome();
    renderHome({ ...testUser, role: 'ADMIN' });

    fireEvent.click(await screen.findByRole('link', { name: 'Panel admina' }));

    expect(await screen.findByText('Panel admina strona')).toBeInTheDocument();
  });

  it('does not show "Panel admina" to a user', async () => {
    stubHome();
    renderHome();

    await screen.findByText('1. Skracacz linków');
    expect(screen.queryByRole('link', { name: 'Panel admina' })).not.toBeInTheDocument();
  });
});

describe('HomePage success messages', () => {
  /** The toast with this text: the page has other status regions, for example the active session banner. */
  async function toast(text: string): Promise<HTMLElement> {
    return (await screen.findByText(text)).closest('[role="status"]') as HTMLElement;
  }

  it('shows "Zapisano profil." after the profile dialog saves (spec 001/R13)', async () => {
    stubHome({ 'PUT /api/users/me': () => jsonResponse(200, { ...testUser, displayName: 'Jan Kowalski' }) });
    renderHome();

    fireEvent.click(await screen.findByRole('button', { name: 'Profil: Anna Nowak' }));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Profil' })).getByRole('button', { name: 'Zapisz' }));

    expect(await toast('Zapisano profil.')).toHaveAttribute('aria-live', 'polite');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('opens "Historia" and shows the notice from the navigation state after a session delete (spec 008/R7)', async () => {
    stubHome();
    renderHome(testUser, { tab: 'history', notice: 'Usunięto sesję.' });

    expect(await toast('Usunięto sesję.')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Historia' })).toHaveAttribute('aria-selected', 'true');
  });

  it('drops the notice from the navigation state, so a reload or Back does not show it again', async () => {
    stubHome();
    let state: unknown;
    function StateProbe() {
      state = useLocation().state;
      return null;
    }
    const page = (initial: unknown) => (
      <MemoryRouter initialEntries={[{ pathname: '/', state: initial }]}>
        <StateProbe />
        <HomePage user={testUser} onLogout={() => Promise.resolve()} onUserChange={() => undefined} onAccountDeleted={() => undefined} />
      </MemoryRouter>
    );
    const { unmount } = render(page({ tab: 'history', notice: 'Usunięto sesję.' }));
    expect(await toast('Usunięto sesję.')).toBeInTheDocument();

    await vi.waitFor(() => expect(state).toEqual({ tab: 'history' }));
    unmount();
    render(page(state));

    expect(await screen.findByRole('tab', { name: 'Historia' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByText('Usunięto sesję.')).not.toBeInTheDocument();
  });

  it('hides the notice with its close button', async () => {
    stubHome();
    renderHome(testUser, { tab: 'history', notice: 'Usunięto sesję.' });

    fireEvent.click(within(await toast('Usunięto sesję.')).getByRole('button', { name: 'Zamknij komunikat' }));

    expect(screen.queryByText('Usunięto sesję.')).not.toBeInTheDocument();
  });
});

describe('HomePage quick start', () => {
  it('shows each mode with its phases and time from GET /api/modes, and the three levels', async () => {
    stubHome({ 'GET /api/modes': () => jsonResponse(200, twoModes) });
    renderHome();
    await openQuickStart();

    expect(await screen.findByRole('radio', { name: /System Design/ })).toBeChecked();
    expect(screen.getByText('Projekt systemu · 15 min')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /Product Sense/ })).not.toBeChecked();
    for (const level of ['Junior', 'Mid', 'Senior']) {
      expect(screen.getByRole('radio', { name: level })).toBeInTheDocument();
    }
  });

  it('creates a session with the chosen mode and level and opens it', async () => {
    const fetch = stubHome({
      'GET /api/modes': () => jsonResponse(200, twoModes),
      'POST /api/sessions': () => jsonResponse(201, { id: 'new-session' }),
    });
    renderHome();
    await openQuickStart();

    fireEvent.click(await screen.findByRole('radio', { name: /Product Sense/ }));
    fireEvent.click(screen.getByRole('radio', { name: 'Senior' }));
    expect(screen.getByText('Product Sense · Senior · 15 min')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Wylosuj i zacznij' }));

    expect(await screen.findByText('Sesja new-session')).toBeInTheDocument();
    expect(postedBody(fetch)).toEqual({ mode: 'PRODUCT_SENSE', level: 'SENIOR', language: 'PL', liveNotes: true });
  });

  it('opens the active session when the create answers 409', async () => {
    stubHome({
      'POST /api/sessions': () =>
        jsonResponse(409, { statusCode: 409, message: 'An active session exists', activeSessionId: 'active-1' }),
    });
    renderHome();
    await openQuickStart();

    fireEvent.click(await screen.findByRole('button', { name: 'Wylosuj i zacznij' }));

    expect(await screen.findByText('Sesja active-1')).toBeInTheDocument();
  });

  it('shows "Brak zadań dla tego trybu i poziomu." when the create answers 404', async () => {
    stubHome({ 'POST /api/sessions': () => jsonResponse(404, { statusCode: 404, message: 'no task' }) });
    renderHome();
    await openQuickStart();

    fireEvent.click(await screen.findByRole('button', { name: 'Wylosuj i zacznij' }));

    expect(await screen.findByText('Brak zadań dla tego trybu i poziomu.')).toBeInTheDocument();
  });

  it("shows the language with the user's default language chosen, and live notes on (spec 003/R6)", async () => {
    stubHome();
    renderHome({ ...testUser, defaultLanguage: 'EN' });
    await openQuickStart();

    const language = await screen.findByRole('group', { name: '3. Język rozmowy' });
    expect(within(language).getByRole('radio', { name: 'angielski' })).toBeChecked();
    expect(within(language).getByRole('radio', { name: 'polski' })).not.toBeChecked();
    const notes = screen.getByRole('group', { name: '4. Notatki na żywo' });
    expect(within(notes).getByRole('switch', { name: 'Pokazuj notatki na żywo' })).toBeChecked();
  });

  it('creates the session with the chosen language and live notes off (spec 003/A10)', async () => {
    const fetch = stubHome({ 'POST /api/sessions': () => jsonResponse(201, { id: 'new-session' }) });
    renderHome();
    await openQuickStart();

    fireEvent.click(await screen.findByRole('radio', { name: 'angielski' }));
    fireEvent.click(screen.getByRole('switch', { name: 'Pokazuj notatki na żywo' }));
    expect(screen.getByRole('switch', { name: 'Pokazuj notatki na żywo' })).not.toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: 'Wylosuj i zacznij' }));

    await screen.findByText('Sesja new-session');
    expect(postedBody(fetch)).toEqual({ mode: 'SYSTEM_DESIGN', level: 'MID', language: 'EN', liveNotes: false });
  });

  it('uses System Design and MID by default', async () => {
    const fetch = stubHome({ 'POST /api/sessions': () => jsonResponse(201, { id: 's' }) });
    renderHome();
    await openQuickStart();

    expect(await screen.findByRole('radio', { name: 'Mid' })).toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: 'Wylosuj i zacznij' }));
    await screen.findByText('Sesja s');
    expect(postedBody(fetch)).toEqual({ mode: 'SYSTEM_DESIGN', level: 'MID', language: 'PL', liveNotes: true });
  });
});
