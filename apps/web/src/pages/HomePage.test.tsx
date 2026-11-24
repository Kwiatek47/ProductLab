import { fireEvent, screen } from '@testing-library/react';
import { afterEach, vi } from 'vitest';
import { postedBody, renderHome, stubHome, twoModes } from '../home/home-test-helpers';
import { jsonResponse, testUser } from '../test-helpers';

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
    expect(postedBody(fetch)).toEqual({ mode: 'PRODUCT_SENSE', level: 'SENIOR' });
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

  it('uses System Design and MID by default', async () => {
    const fetch = stubHome({ 'POST /api/sessions': () => jsonResponse(201, { id: 's' }) });
    renderHome();
    await openQuickStart();

    expect(await screen.findByRole('radio', { name: 'Mid' })).toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: 'Wylosuj i zacznij' }));
    await screen.findByText('Sesja s');
    expect(postedBody(fetch)).toEqual({ mode: 'SYSTEM_DESIGN', level: 'MID' });
  });
});
