import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, vi } from 'vitest';
import type { PhaseState, SessionState } from '../api';
import { SocketError } from '../session-socket';
import { FakeSessionSocket, startedState } from '../test-helpers';
import { SessionPage } from './SessionPage';

/** Phase stepper, proposal card and phase change: spec 005/US5, state 2.3. */

let socket: FakeSessionSocket;

vi.mock('../session-socket', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../session-socket')>()),
  openSessionSocket: () => socket,
}));

beforeEach(() => {
  socket = new FakeSessionSocket();
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
  vi.setSystemTime(new Date('2026-11-24T10:00:00Z'));
});

afterEach(() => {
  vi.useRealTimers();
});

function phase(order: number, key: string, name: string, status: PhaseState['status']): PhaseState {
  const active = status === 'ACTIVE';
  return {
    id: `phase-${order + 1}`,
    order,
    key,
    name,
    timeLimitSeconds: 900,
    status,
    board: { nodes: [], edges: [] },
    boardVersion: 0,
    startedAt: active ? '2026-11-24T10:00:00.000Z' : null,
    endsAt: active ? '2026-11-24T10:15:00.000Z' : null,
    endedAt: null,
  };
}

const decomposition: SessionState = {
  ...startedState,
  mode: 'PRODUCT_DECOMPOSITION',
  totalSeconds: 2700,
  deadlineAt: '2026-11-24T10:45:00.000Z',
  phases: [
    phase(0, 'product_sense', 'Product sense', 'ACTIVE'),
    phase(1, 'ui', 'Projekt interfejsu', 'PENDING'),
    phase(2, 'system_design', 'Projekt systemu', 'PENDING'),
  ],
};

const proposal = { nextPhase: { id: 'phase-2', key: 'ui', name: 'Projekt interfejsu' } };

/** The state after "Przejdź dalej": the UI phase runs. */
const secondPhase: SessionState = {
  ...decomposition,
  phases: [
    { ...decomposition.phases[0]!, status: 'DONE', endedAt: '2026-11-24T10:15:00.000Z' },
    { ...phase(1, 'ui', 'Projekt interfejsu', 'ACTIVE'), startedAt: '2026-11-24T10:15:00.000Z', endsAt: '2026-11-24T10:30:00.000Z' },
    decomposition.phases[2]!,
  ],
};

async function openWithState(state: SessionState = decomposition) {
  socket.respond('session:join', () => state);
  render(
    <MemoryRouter initialEntries={['/sessions/session-1']}>
      <Routes>
        <Route path="/sessions/:id" element={<SessionPage />} />
      </Routes>
    </MemoryRouter>,
  );
  await act(() => socket.connect());
  await screen.findByRole('heading', { name: 'Tablica · Product sense' });
}

const card = () => screen.queryByRole('region', { name: 'Propozycja zmiany fazy' });
const phaseClock = () => screen.getByRole('timer', { name: 'Czas fazy' });

describe('SessionPage phases', () => {
  it('shows the phase stepper with the active phase', async () => {
    await openWithState();

    const steps = within(screen.getByRole('list', { name: 'Fazy' })).getAllByRole('listitem');
    expect(steps.map((step) => step.textContent)).toEqual(['Product sense', 'Projekt interfejsu', 'Projekt systemu']);
    expect(steps[0]).toHaveAttribute('aria-current', 'step');
  });

  it('shows the proposal card after phase:proposed, with an orange phase clock (state 2.3)', async () => {
    await openWithState();
    expect(card()).not.toBeInTheDocument();
    expect(phaseClock()).not.toHaveClass('text-orange-600');

    act(() => socket.emitFromServer('phase:proposed', proposal));

    expect(card()).toHaveTextContent('Agent proponuje przejście do fazy Projekt interfejsu');
    expect(within(card()!).getByRole('button', { name: 'Przejdź dalej' })).toBeInTheDocument();
    expect(within(card()!).getByRole('button', { name: 'Jeszcze chwilę' })).toBeInTheDocument();
    expect(phaseClock()).toHaveClass('text-orange-600');
  });

  it('shows the card of a proposal that waited during a refresh', async () => {
    await openWithState({ ...decomposition, pendingPhaseProposal: proposal });

    expect(card()).toHaveTextContent('Projekt interfejsu');
  });

  it('turns the phase clock orange when the phase time is up', async () => {
    await openWithState();

    act(() => {
      vi.advanceTimersByTime(15 * 60 * 1000);
    });

    expect(phaseClock()).toHaveTextContent('00:00');
    expect(phaseClock()).toHaveClass('text-orange-600');
  });

  it('"Przejdź dalej" sends accept and shows the board and stepper of the next phase', async () => {
    socket.respond('phase:respond', () => secondPhase);
    await openWithState({ ...decomposition, pendingPhaseProposal: proposal });

    await act(async () => {
      fireEvent.click(within(card()!).getByRole('button', { name: 'Przejdź dalej' }));
      await Promise.resolve();
    });

    expect(socket.sent.at(-1)).toEqual({ event: 'phase:respond', payload: { accept: true } });
    expect(card()).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Tablica · Projekt interfejsu' })).toBeInTheDocument();
    expect(within(screen.getByRole('list', { name: 'Paleta' })).getAllByRole('button').map((b) => b.textContent)).toEqual([
      'Ekran',
      'Blok',
    ]);
    const steps = within(screen.getByRole('list', { name: 'Fazy' })).getAllByRole('listitem');
    expect(steps[1]).toHaveAttribute('aria-current', 'step');
    expect(steps[0]).toHaveTextContent('✓');
  });

  it('"Przejdź dalej" first sends a board change made in the last 0.5 s (spec 004/R6)', async () => {
    socket.respond('board:update', (payload) => ({ phaseId: 'phase-1', version: (payload as { version: number }).version }));
    socket.respond('phase:respond', () => secondPhase);
    await openWithState({ ...decomposition, pendingPhaseProposal: proposal });

    fireEvent.click(within(screen.getByRole('list', { name: 'Paleta' })).getByRole('button', { name: 'Użytkownik' }));
    await act(async () => {
      fireEvent.click(within(card()!).getByRole('button', { name: 'Przejdź dalej' }));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(socket.sent.map((sent) => sent.event).slice(-2)).toEqual(['board:update', 'phase:respond']);
    expect(socket.sent.at(-2)?.payload).toMatchObject({ phaseId: 'phase-1', version: 1, nodes: [{ type: 'user' }] });
  });

  it('hides a card that another tab already answered: INVALID_STATE loads the state again', async () => {
    socket.respond('phase:respond', () => {
      throw new SocketError('INVALID_STATE', 'No phase change proposal');
    });
    await openWithState({ ...decomposition, pendingPhaseProposal: proposal });
    socket.respond('session:join', () => ({ ...decomposition, pendingPhaseProposal: null }));

    await act(async () => {
      fireEvent.click(within(card()!).getByRole('button', { name: 'Jeszcze chwilę' }));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(socket.sent.at(-1)).toEqual({ event: 'session:join', payload: { sessionId: 'session-1' } });
    expect(card()).not.toBeInTheDocument();
  });

  it('"Jeszcze chwilę" sends decline and hides the card; the phase stays', async () => {
    socket.respond('phase:respond', () => ({ ...decomposition, pendingPhaseProposal: null }));
    await openWithState({ ...decomposition, pendingPhaseProposal: proposal });

    await act(async () => {
      fireEvent.click(within(card()!).getByRole('button', { name: 'Jeszcze chwilę' }));
      await Promise.resolve();
    });

    expect(socket.sent.at(-1)).toEqual({ event: 'phase:respond', payload: { accept: false } });
    expect(card()).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Tablica · Product sense' })).toBeInTheDocument();
  });

  it('keeps the card and shows an error when the answer fails', async () => {
    socket.respond('phase:respond', () => {
      throw new Error('lost');
    });
    await openWithState({ ...decomposition, pendingPhaseProposal: proposal });

    await act(async () => {
      fireEvent.click(within(card()!).getByRole('button', { name: 'Przejdź dalej' }));
      await Promise.resolve();
    });

    expect(card()).toBeInTheDocument();
    expect(within(card()!).getByRole('alert')).toHaveTextContent('Nie udało się');
  });

  it('switches to the next phase on phase:changed from another tab', async () => {
    await openWithState({ ...decomposition, pendingPhaseProposal: proposal });

    act(() =>
      socket.emitFromServer('phase:changed', { phase: secondPhase.phases[1], endsAt: '2026-11-24T10:30:00.000Z' }),
    );

    expect(card()).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Tablica · Projekt interfejsu' })).toBeInTheDocument();
    expect(phaseClock()).toHaveTextContent('30:00');
  });
});
