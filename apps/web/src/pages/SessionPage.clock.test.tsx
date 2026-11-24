import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, vi } from 'vitest';
import type { SessionState } from '../api';
import { FakeSessionSocket, startedState } from '../test-helpers';
import { SessionPage } from './SessionPage';

/** Session clock, warning, end and resume: spec 005/US6, US7, states 2.4, 2.5 and 3.1. */

let socket: FakeSessionSocket;

vi.mock('../session-socket', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../session-socket')>()),
  openSessionSocket: () => socket,
}));

beforeEach(() => {
  socket = new FakeSessionSocket();
  // Only the clock is fake: Testing Library still waits with real timeouts.
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
  vi.setSystemTime(new Date('2026-11-24T10:00:00Z'));
});

afterEach(() => {
  vi.useRealTimers();
});

async function openWithState(state: SessionState = startedState) {
  socket.respond('session:join', () => state);
  render(
    <MemoryRouter initialEntries={['/sessions/session-1']}>
      <Routes>
        <Route path="/" element={<p>Strona główna</p>} />
        <Route path="/sessions/:id" element={<SessionPage />} />
      </Routes>
    </MemoryRouter>,
  );
  await act(() => socket.connect());
}

function passSeconds(seconds: number) {
  act(() => {
    vi.advanceTimersByTime(seconds * 1000);
  });
}

const sessionClock = () => screen.getByRole('timer', { name: 'Czas sesji' });
const phaseClock = () => screen.getByRole('timer', { name: 'Czas fazy' });

describe('SessionPage clock and end', () => {
  it('shows the phase clock and the session clock counting down to their end times', async () => {
    await openWithState();

    expect(await screen.findByRole('timer', { name: 'Czas sesji' })).toHaveTextContent('15:00');
    expect(phaseClock()).toHaveTextContent('15:00');
    passSeconds(61);

    expect(sessionClock()).toHaveTextContent('13:59');
    expect(phaseClock()).toHaveTextContent('13:59');
  });

  it('shows no clocks and no "Zakończ" before the start', async () => {
    await openWithState({ ...startedState, status: 'CREATED', startedAt: null, deadlineAt: null });

    await screen.findByRole('button', { name: 'Zaczynamy' });
    expect(screen.queryByRole('timer')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Zakończ' })).not.toBeInTheDocument();
  });

  it('shows the warning banner and an orange session clock after timer:warning (state 2.5)', async () => {
    await openWithState();
    await screen.findByRole('timer', { name: 'Czas sesji' });
    expect(screen.queryByText(/Ostatnie 5 minut/)).not.toBeInTheDocument();

    act(() => socket.emitFromServer('timer:warning', { secondsLeft: 300 }));

    expect(screen.getByRole('alert')).toHaveTextContent('Ostatnie 5 minut sesji');
    expect(sessionClock()).toHaveClass('text-orange-600');
  });

  it('shows the warning from the deadline after a refresh inside the last 5 minutes', async () => {
    vi.setSystemTime(new Date('2026-11-24T10:11:00Z'));

    await openWithState();

    expect(await screen.findByText(/Ostatnie 5 minut sesji/)).toBeInTheDocument();
    expect(sessionClock()).toHaveTextContent('04:00');
  });

  it('disables "Wyślij" while the agent thinks and shows the thinking dots (state 2.5)', async () => {
    await openWithState();
    const field = await screen.findByLabelText('Twoja odpowiedź');
    fireEvent.change(field, { target: { value: 'Dodam cache.' } });
    expect(screen.getByRole('button', { name: 'Wyślij' })).toBeEnabled();

    act(() => socket.emitFromServer('agent:thinking', { active: true }));
    fireEvent.keyDown(field, { key: 'Enter' });

    expect(screen.getByRole('button', { name: 'Wyślij' })).toBeDisabled();
    expect(screen.getByText('Agent myśli…')).toBeInTheDocument();
    expect(socket.sent.map((sent) => sent.event)).not.toContain('message:send');
  });

  it('shows the reconnect banner, disables the actions and keeps the clock running (state 2.4)', async () => {
    await openWithState();
    const field = await screen.findByLabelText('Twoja odpowiedź');
    fireEvent.change(field, { target: { value: 'Dodam cache.' } });

    act(() => socket.emitFromServer('disconnect', 'transport close'));
    passSeconds(30);

    expect(screen.getByRole('alert')).toHaveTextContent('Utracono połączenie');
    expect(screen.getByRole('button', { name: 'Wyślij' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Zakończ' })).toBeDisabled();
    expect(sessionClock()).toHaveTextContent('14:30');

    await act(() => socket.connect());

    expect(screen.queryByText(/Utracono połączenie/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Wyślij' })).toBeEnabled();
    expect(socket.sent.filter((sent) => sent.event === 'session:join')).toHaveLength(2);
  });

  it('makes the board read only while the connection is lost (state 2.4)', async () => {
    await openWithState();
    expect(await screen.findByRole('list', { name: 'Paleta' })).toBeInTheDocument();

    act(() => socket.emitFromServer('disconnect', 'transport close'));

    expect(screen.queryByRole('list', { name: 'Paleta' })).not.toBeInTheDocument();
  });

  it('"Zakończ" asks first; "Wróć do rozmowy" closes the question without ending (state 3.1)', async () => {
    await openWithState();

    fireEvent.click(await screen.findByRole('button', { name: 'Zakończ' }));
    const dialog = screen.getByRole('dialog', { name: 'Zakończyć sesję?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Wróć do rozmowy' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(socket.sent.map((sent) => sent.event)).not.toContain('session:end');
  });

  it('disables "Zakończ i oceń" while the connection is lost', async () => {
    await openWithState();
    fireEvent.click(await screen.findByRole('button', { name: 'Zakończ' }));

    act(() => socket.emitFromServer('disconnect', 'transport close'));

    expect(screen.getByRole('button', { name: 'Zakończ i oceń' })).toBeDisabled();
    await act(() => socket.connect());
    expect(screen.getByRole('button', { name: 'Zakończ i oceń' })).toBeEnabled();
  });

  it('"Zakończ i oceń" ends the session and shows that the evaluation runs', async () => {
    await openWithState();
    socket.respond('session:end', () => ({ ...startedState, status: 'EVALUATING', endedAt: '2026-11-24T10:05:00.000Z' }));

    fireEvent.click(await screen.findByRole('button', { name: 'Zakończ' }));
    fireEvent.click(screen.getByRole('button', { name: 'Zakończ i oceń' }));

    expect(await screen.findByRole('heading', { name: 'Sesja zakończona' })).toBeInTheDocument();
    expect(screen.getByText(/Oceniamy Twoją sesję/)).toBeInTheDocument();
    expect(socket.sent.at(-1)).toEqual({ event: 'session:end', payload: undefined });
    expect(screen.queryByRole('timer')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Twoja odpowiedź')).not.toBeInTheDocument();
  });

  it('shows an abandoned session without a score when the deadline ends an empty session', async () => {
    await openWithState();
    await screen.findByRole('timer', { name: 'Czas sesji' });

    act(() => socket.emitFromServer('session:status', { status: 'ABANDONED' }));

    expect(screen.getByRole('heading', { name: 'Sesja zakończona bez oceny' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Wróć do strony głównej' })).toBeInTheDocument();
  });
});
