import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, vi } from 'vitest';
import type { EvaluationView, SessionState } from '../api';
import { jsonResponse, startedState, stubFetch } from '../test-helpers';
import { SessionResult } from './SessionResult';

const EVALUATION_URL = 'GET /api/sessions/session-1/evaluation';
const RETRY_URL = 'POST /api/sessions/session-1/evaluation';

const evaluation: EvaluationView = {
  sessionId: 'session-1',
  overallScore: 66,
  strengths: ['Jasny podział na serwisy.', 'Dobre pytania o ruch.', 'Cache przed bazą.'],
  improvements: ['Brak kolejki.', 'Mało o awariach.', 'Brak metryk.'],
  createdAt: '2026-11-24T10:16:00.000Z',
  phases: [
    {
      key: 'system_design',
      name: 'Projekt systemu',
      criteria: [
        { key: 'components_responsibilities', name: 'Komponenty i odpowiedzialności', score: 4, justification: 'Serwisy mają jasne role.' },
        { key: 'scaling', name: 'Skalowanie', score: 3, justification: 'Cache jest, brak shardingu.' },
        { key: 'requirement_reaction', name: 'Reakcja na nowe wymagania', score: 4, justification: 'Dobra reakcja na wzrost ruchu.' },
      ],
    },
  ],
};

function ended(status: SessionState['status']): SessionState {
  return { ...startedState, status, endedAt: '2026-11-24T10:15:00.000Z' };
}

function renderResult(state: SessionState) {
  render(
    <MemoryRouter>
      <SessionResult state={state} />
    </MemoryRouter>,
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('SessionResult (spec 007, page "Sesja: stany")', () => {
  it('3.2: says that the evaluation runs and that the page can be closed', () => {
    renderResult(ended('EVALUATING'));

    expect(screen.getByRole('heading', { name: 'Oceniamy Twoją sesję' })).toBeInTheDocument();
    expect(screen.getByText(/Możesz zamknąć tę stronę/)).toBeInTheDocument();
    expect(screen.getByText(/w historii sesji/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Wróć na stronę główną' })).toHaveAttribute('href', '/');
  });

  it('3.3: shows the score, the session details, strengths, things to improve and the criteria by phase', async () => {
    stubFetch({ [EVALUATION_URL]: () => jsonResponse(200, evaluation) });

    renderResult(ended('COMPLETED'));

    expect(await screen.findByText('66')).toBeInTheDocument();
    expect(screen.getByText('na 100')).toBeInTheDocument();
    expect(screen.getByText('3. Skracacz linków')).toBeInTheDocument();
    expect(screen.getByText('System Design · Mid · język polski')).toBeInTheDocument();
    const strengths = screen.getByRole('region', { name: 'Mocne strony' });
    expect(within(strengths).getAllByRole('listitem').map((item) => item.textContent)).toEqual(evaluation.strengths);
    const improvements = screen.getByRole('region', { name: 'Do poprawy' });
    expect(within(improvements).getAllByRole('listitem').map((item) => item.textContent)).toEqual(evaluation.improvements);
    const phase = screen.getByRole('region', { name: 'Projekt systemu' });
    const criteria = within(phase).getAllByRole('listitem');
    expect(criteria).toHaveLength(3);
    expect(within(criteria[1] as HTMLElement).getByText('Skalowanie')).toBeInTheDocument();
    expect(within(criteria[1] as HTMLElement).getByText('3/5')).toBeInTheDocument();
    expect(within(criteria[1] as HTMLElement).getByText('Cache jest, brak shardingu.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Wróć na stronę główną' })).toHaveAttribute('href', '/');
  });

  it('3.3: links to the conversation and the boards (spec 008, "Zobacz rozmowę i tablice")', async () => {
    stubFetch({ [EVALUATION_URL]: () => jsonResponse(200, evaluation) });

    renderResult(ended('COMPLETED'));

    expect(await screen.findByRole('link', { name: 'Zobacz rozmowę i tablice' })).toHaveAttribute(
      'href',
      '/sessions/session-1/details',
    );
  });

  it.each(['EVALUATING', 'EVALUATION_FAILED', 'ABANDONED'] as const)(
    'links to the conversation and the boards in state %s, where the delete is too',
    (status) => {
      renderResult(ended(status));

      expect(screen.getByRole('link', { name: 'Zobacz rozmowę i tablice' })).toHaveAttribute(
        'href',
        '/sessions/session-1/details',
      );
    },
  );

  it('3.3: shows an error with a retry when the result cannot be loaded', async () => {
    let calls = 0;
    stubFetch({
      [EVALUATION_URL]: () => {
        calls += 1;
        return calls === 1 ? jsonResponse(500, { statusCode: 500, error: 'Internal Server Error', message: 'x' }) : jsonResponse(200, evaluation);
      },
    });

    renderResult(ended('COMPLETED'));
    fireEvent.click(await screen.findByRole('button', { name: 'Spróbuj ponownie' }));

    expect(await screen.findByText('66')).toBeInTheDocument();
  });

  it('3.4: says that the evaluation failed and nothing is lost, with "Oceń ponownie"', () => {
    renderResult(ended('EVALUATION_FAILED'));

    expect(screen.getByRole('heading', { name: 'Nie udało się ocenić sesji' })).toBeInTheDocument();
    expect(screen.getByText(/Twoja rozmowa i tablice są zapisane/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Oceń ponownie' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Wróć na stronę główną' })).toBeInTheDocument();
  });

  it('3.4: "Oceń ponownie" sends the retry and stays blocked until the new status comes (007/R8)', async () => {
    const fetch = stubFetch({ [RETRY_URL]: () => new Response(null, { status: 202 }) });

    renderResult(ended('EVALUATION_FAILED'));
    const button = screen.getByRole('button', { name: 'Oceń ponownie' });
    fireEvent.click(button);
    fireEvent.click(button);

    expect(button).toBeDisabled();
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(button).toBeDisabled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('3.4: shows no error for 409, because a retry in another tab already changed the status', async () => {
    stubFetch({
      [RETRY_URL]: () => jsonResponse(409, { statusCode: 409, error: 'Conflict', message: 'Only a failed evaluation can be retried' }),
    });

    renderResult(ended('EVALUATION_FAILED'));
    const button = screen.getByRole('button', { name: 'Oceń ponownie' });
    fireEvent.click(button);
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(button).toBeDisabled();
  });

  it('3.4: shows an error when the retry fails, and the button works again', async () => {
    stubFetch({ [RETRY_URL]: () => jsonResponse(500, { statusCode: 500, error: 'Internal Server Error', message: 'x' }) });

    renderResult(ended('EVALUATION_FAILED'));
    fireEvent.click(screen.getByRole('button', { name: 'Oceń ponownie' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Nie udało się ponowić oceny. Spróbuj jeszcze raz.');
    expect(screen.getByRole('button', { name: 'Oceń ponownie' })).toBeEnabled();
  });

  it('3.5: says that the session was abandoned and why', () => {
    renderResult(ended('ABANDONED'));

    expect(screen.getByRole('heading', { name: 'Sesja porzucona' })).toBeInTheDocument();
    expect(screen.getByText(/nie było żadnej wiadomości ani elementu na tablicy/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Wróć na stronę główną' })).toBeInTheDocument();
  });
});
