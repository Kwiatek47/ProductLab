import { fireEvent, screen } from '@testing-library/react';
import { afterEach, vi } from 'vitest';
import { jsonResponse } from '../test-helpers';
import { ACTIVE_URL, activeSession, page, renderHome, stubHome } from './home-test-helpers';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Active session banner (spec 003/R5, UI)', () => {
  it('shows "Wróć do sesji" for an active session, and it opens the session', async () => {
    stubHome({ [ACTIVE_URL]: () => jsonResponse(200, page([activeSession])) });
    renderHome();

    expect(await screen.findByText('Czat dla zespołów', { selector: 'span' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: 'Wróć do sesji' }));

    expect(await screen.findByText('Sesja active-1')).toBeInTheDocument();
  });

  it('shows no banner without an active session', async () => {
    stubHome();
    renderHome();

    await screen.findByText('1. Skracacz linków');
    expect(screen.queryByRole('link', { name: 'Wróć do sesji' })).not.toBeInTheDocument();
  });

  it('shows no banner when the request fails', async () => {
    stubHome({ [ACTIVE_URL]: () => jsonResponse(500, { statusCode: 500 }) });
    renderHome();

    await screen.findByText('1. Skracacz linków');
    expect(screen.queryByRole('link', { name: 'Wróć do sesji' })).not.toBeInTheDocument();
  });
});
