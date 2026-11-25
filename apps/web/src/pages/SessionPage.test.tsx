import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, vi } from 'vitest';
import type { MessageView, ObservationView, RequirementView } from '../api';
import { SocketError } from '../session-socket';
import { createdState, FakeSessionSocket, jsonResponse, startedState, stubFetch } from '../test-helpers';
import { SessionPage } from './SessionPage';

let socket: FakeSessionSocket;

vi.mock('../session-socket', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../session-socket')>()),
  openSessionSocket: () => socket,
}));

beforeEach(() => {
  socket = new FakeSessionSocket();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function agentMessage(id: string, text: string): MessageView {
  return { id, role: 'AGENT', source: 'TEXT', text, createdAt: '2026-11-24T10:00:01.000Z' };
}

const requirement: RequirementView = {
  id: 'r1',
  text: 'Linki wygasają po 30 dniach.',
  phaseId: 'phase-1',
  releasedAt: '2026-11-24T10:05:00.000Z',
};

const observation: ObservationView = {
  id: 'o1',
  phaseId: 'phase-1',
  criterion: 'scaling',
  criterionName: 'Skalowanie',
  sentiment: 'POSITIVE',
  text: 'Dobry pomysł na cache.',
  createdAt: '2026-11-24T10:05:00.000Z',
};

function renderSession() {
  render(
    <MemoryRouter initialEntries={['/sessions/session-1']}>
      <Routes>
        <Route path="/" element={<p>Strona główna</p>} />
        <Route path="/sessions/:id" element={<SessionPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

/** Opens the page and lets the socket connect. */
async function openWithState(state = createdState) {
  socket.respond('session:join', () => state);
  renderSession();
  await act(() => socket.connect());
}

/** The result after a retry, for the session screen tests. */
const RETRIED_RESULT = {
  sessionId: 'session-1',
  overallScore: 75,
  strengths: ['S1', 'S2', 'S3'],
  improvements: ['I1', 'I2', 'I3'],
  createdAt: '2026-11-24T10:16:00.000Z',
  phases: [],
};

describe('SessionPage', () => {
  it('joins the session from the URL after the connection opens', async () => {
    await openWithState();

    expect(socket.sent[0]).toEqual({ event: 'session:join', payload: { sessionId: 'session-1' } });
  });

  it('shows the brief: task, phases with limits, the board rule, total time and the buttons', async () => {
    await openWithState();

    expect(await screen.findByRole('heading', { name: 'Skracacz linków' })).toBeInTheDocument();
    expect(screen.getByText('Zaprojektuj serwis skracający linki.')).toBeInTheDocument();
    const phases = screen.getByRole('list', { name: 'Fazy i limity czasu' });
    expect(within(phases).getByText('Projekt systemu')).toBeInTheDocument();
    expect(within(phases).getByText('15 min')).toBeInTheDocument();
    expect(screen.getByText(/Łączny czas/)).toHaveTextContent('Łączny czas: 15 min.');
    expect(screen.getByText(/Agent nigdy nie edytuje Twojej tablicy/)).toBeInTheDocument();
    expect(screen.getByText(/Zegar ruszy po kliknięciu „Zaczynamy”/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Wróć' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Zaczynamy' })).toBeInTheDocument();
  });

  it('"Zaczynamy" starts the session and shows the first agent question in the conversation', async () => {
    await openWithState();
    socket.respond('session:start', () => startedState);

    fireEvent.click(await screen.findByRole('button', { name: 'Zaczynamy' }));
    const conversation = await screen.findByRole('region', { name: 'Rozmowa' });
    act(() => socket.emitFromServer('agent:thinking', { active: true }));

    expect(within(conversation).getByText('Agent myśli…')).toBeInTheDocument();
    act(() => {
      socket.emitFromServer('message:new', agentMessage('m1', 'Od czego zaczniesz projekt?'));
      socket.emitFromServer('agent:thinking', { active: false });
    });

    expect(socket.sent.map((sent) => sent.event)).toContain('session:start');
    expect(within(conversation).getByText('Od czego zaczniesz projekt?')).toBeInTheDocument();
    expect(within(conversation).queryByText('Agent myśli…')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Zaczynamy' })).not.toBeInTheDocument();
  });

  it('joins again after a reconnect and keeps a message that arrives before the acknowledgement', async () => {
    const first = agentMessage('m1', 'Pierwsze pytanie');
    await openWithState({ ...startedState, messages: [first] });
    await screen.findByText('Pierwsze pytanie');
    socket.respond('session:join', () => {
      socket.emitFromServer('message:new', agentMessage('m2', 'Pytanie w trakcie wznowienia'));
      return { ...startedState, messages: [first] };
    });

    await act(() => socket.connect());

    expect(socket.sent.filter((sent) => sent.event === 'session:join')).toHaveLength(2);
    expect(await screen.findByText('Pytanie w trakcie wznowienia')).toBeInTheDocument();
    expect(screen.getAllByText('Pierwsze pytanie')).toHaveLength(1);
  });

  it('keeps the first question and the thinking state that arrive before the start acknowledgement', async () => {
    await openWithState();
    socket.respond('session:start', () => {
      socket.emitFromServer('agent:thinking', { active: true });
      socket.emitFromServer('message:new', agentMessage('m1', 'Szybkie pytanie'));
      return startedState;
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Zaczynamy' }));
    const conversation = await screen.findByRole('region', { name: 'Rozmowa' });

    expect(within(conversation).getByText('Szybkie pytanie')).toBeInTheDocument();
    expect(within(conversation).getByText('Agent myśli…')).toBeInTheDocument();
  });

  it('sends a text message, shows it once and clears the field', async () => {
    await openWithState({ ...startedState, messages: [agentMessage('m1', 'Od czego zaczniesz?')] });
    const mine: MessageView = { id: 'm2', role: 'USER', source: 'TEXT', text: 'Od bazy danych.', createdAt: '' };
    socket.respond('message:send', () => {
      socket.emitFromServer('message:new', mine);
      return mine;
    });

    const field = await screen.findByLabelText('Twoja odpowiedź');
    fireEvent.change(field, { target: { value: 'Od bazy danych.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Wyślij' }));

    await waitFor(() => expect(field).toHaveValue(''));
    expect(socket.sent.at(-1)).toEqual({ event: 'message:send', payload: { text: 'Od bazy danych.' } });
    expect(screen.getAllByText('Od bazy danych.')).toHaveLength(1);
  });

  it('disables "Wyślij" while the field is empty', async () => {
    await openWithState(startedState);

    expect(await screen.findByRole('button', { name: 'Wyślij' })).toBeDisabled();
  });

  it('"Wróć" deletes the session only while it is CREATED and goes home', async () => {
    const fetch = stubFetch({ 'DELETE /api/sessions/session-1?status=CREATED': () => new Response(null, { status: 204 }) });
    await openWithState();

    fireEvent.click(await screen.findByRole('button', { name: 'Wróć' }));

    expect(await screen.findByText('Strona główna')).toBeInTheDocument();
    // The precondition keeps a session that started or ended in another tab (spec 008/R3).
    expect(fetch).toHaveBeenCalledWith('/api/sessions/session-1?status=CREATED', expect.objectContaining({ method: 'DELETE' }));
    expect(socket.closed).toBe(true);
  });

  it('shows "Nie znaleziono sesji." when the join answers NOT_FOUND', async () => {
    socket.respond('session:join', () => {
      throw new SocketError('NOT_FOUND', 'Session not found');
    });
    renderSession();
    await act(() => socket.connect());

    expect(await screen.findByText('Nie znaleziono sesji.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Wróć do strony głównej' })).toBeInTheDocument();
  });

  it('shows a released requirement in "Nowe wymagania" and a live note in "Notatki na żywo" (state 2.1)', async () => {
    await openWithState(startedState);
    const requirements = await screen.findByRole('region', { name: 'Nowe wymagania' });
    const notes = screen.getByRole('region', { name: 'Notatki na żywo' });

    act(() => {
      socket.emitFromServer('requirement:new', requirement);
      socket.emitFromServer('observation:new', observation);
    });

    expect(within(requirements).getByText('Linki wygasają po 30 dniach.')).toBeInTheDocument();
    expect(within(requirements).getByText(/Projekt systemu · 05:00 od startu/)).toBeInTheDocument();
    expect(within(notes).getByText('Skalowanie')).toBeInTheDocument();
    expect(within(notes).getByText('Dobry pomysł na cache.')).toBeInTheDocument();
  });

  it('shows the requirements and notes of the state, and keeps one that arrives before a new join acknowledgement', async () => {
    await openWithState({ ...startedState, requirements: [requirement], observations: [observation] });
    await screen.findByText('Linki wygasają po 30 dniach.');
    const late: RequirementView = { ...requirement, id: 'r2', text: 'Liczba kliknięć.' };
    socket.respond('session:join', () => {
      socket.emitFromServer('requirement:new', late);
      socket.emitFromServer('observation:new', observation);
      return { ...startedState, requirements: [requirement], observations: [observation] };
    });

    await act(() => socket.connect());

    expect(await screen.findByText('Liczba kliknięć.')).toBeInTheDocument();
    expect(screen.getAllByText('Linki wygasają po 30 dniach.')).toHaveLength(1);
    expect(screen.getAllByText('Dobry pomysł na cache.')).toHaveLength(1);
  });

  it('keeps a live note of the first turn that arrives before the start acknowledgement', async () => {
    await openWithState();
    socket.respond('session:start', () => {
      socket.emitFromServer('message:new', agentMessage('m1', 'Szybkie pytanie'));
      socket.emitFromServer('observation:new', observation);
      return startedState;
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Zaczynamy' }));
    const notes = await screen.findByRole('region', { name: 'Notatki na żywo' });

    expect(within(notes).getByText('Dobry pomysł na cache.')).toBeInTheDocument();
  });

  it('hides the live notes panel when live notes are off', async () => {
    await openWithState({ ...startedState, liveNotes: false });

    await screen.findByRole('region', { name: 'Nowe wymagania' });

    expect(screen.queryByRole('region', { name: 'Notatki na żywo' })).not.toBeInTheDocument();
  });

  it('scrolls only the message list to the last message, not the page', async () => {
    const scrollTo = vi.fn();
    const scrollIntoView = vi.fn();
    // jsdom has no layout, so the test records the scroll calls on every element.
    Object.assign(HTMLElement.prototype, { scrollTo, scrollIntoView });
    try {
      await openWithState({ ...startedState, messages: [agentMessage('m1', 'Od czego zaczniesz?')] });

      const list = screen.getByText('Od czego zaczniesz?').closest('ol');
      expect(scrollTo).toHaveBeenCalled();
      expect(scrollTo.mock.contexts).toContain(list);
      expect(scrollIntoView).not.toHaveBeenCalled();
    } finally {
      Reflect.deleteProperty(HTMLElement.prototype, 'scrollTo');
      Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView');
    }
  });

  describe('board (spec 004)', () => {
    const boardState = {
      ...startedState,
      phases: startedState.phases.map((phase) => ({
        ...phase,
        boardVersion: 2,
        board: {
          nodes: [{ id: 'n1', type: 'service', position: { x: 40, y: 40 }, data: { text: 'API' } }],
          edges: [],
        },
      })),
    };

    it('shows the board of the current phase with the palette, from the joined state', async () => {
      await openWithState(boardState);

      expect(await screen.findByRole('heading', { name: 'Tablica · Projekt systemu' })).toBeInTheDocument();
      expect(screen.getByRole('list', { name: 'Paleta' })).toBeInTheDocument();
      expect(screen.getByText('API')).toBeInTheDocument();
    });

    it('sends board:update for the current phase with the next version', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      try {
        await openWithState(boardState);
        socket.respond('board:update', (payload) => payload);

        fireEvent.click(within(screen.getByRole('list', { name: 'Paleta' })).getByRole('button', { name: 'Cache' }));
        await act(async () => {
          vi.advanceTimersByTime(500);
          await Promise.resolve();
        });

        const update = socket.sent.find((item) => item.event === 'board:update');
        expect(update?.payload).toMatchObject({ phaseId: 'phase-1', version: 3 });
      } finally {
        vi.useRealTimers();
      }
    });

    it('shows a read-only board without a palette when the session ended', async () => {
      await openWithState({ ...boardState, status: 'EVALUATING' });

      expect(await screen.findByText('API')).toBeInTheDocument();
      expect(screen.queryByRole('list', { name: 'Paleta' })).not.toBeInTheDocument();
    });
  });

  describe('end states (spec 007)', () => {
    it('marks no phase as active after session:status ends the session', async () => {
      await openWithState(startedState);
      expect(within(screen.getByRole('list', { name: 'Fazy' })).getByRole('listitem')).toHaveAttribute(
        'aria-current',
        'step',
      );

      act(() => socket.emitFromServer('session:status', { status: 'EVALUATING' }));

      expect(await screen.findByRole('heading', { name: 'Oceniamy Twoją sesję' })).toBeInTheDocument();
      const step = within(screen.getByRole('list', { name: 'Fazy' })).getByRole('listitem');
      expect(step).not.toHaveAttribute('aria-current');
      expect(within(step).getByLabelText('zakończona')).toBeInTheDocument();
    });

    it('switches from 3.2 to 3.3 on session:status without a reload (007/A9)', async () => {
      const fetch = stubFetch({
        'GET /api/sessions/session-1/evaluation': () =>
          jsonResponse(200, {
            sessionId: 'session-1',
            overallScore: 66,
            strengths: ['S1', 'S2', 'S3'],
            improvements: ['I1', 'I2', 'I3'],
            createdAt: '2026-11-24T10:16:00.000Z',
            phases: [
              {
                key: 'system_design',
                name: 'Projekt systemu',
                criteria: [{ key: 'scaling', name: 'Skalowanie', score: 3, justification: 'Brak shardingu.' }],
              },
            ],
          }),
      });
      await openWithState({ ...startedState, status: 'EVALUATING' });
      expect(await screen.findByRole('heading', { name: 'Oceniamy Twoją sesję' })).toBeInTheDocument();
      expect(fetch).not.toHaveBeenCalled();

      act(() => socket.emitFromServer('session:status', { status: 'COMPLETED' }));

      expect(await screen.findByText('66')).toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: 'Oceniamy Twoją sesję' })).not.toBeInTheDocument();
      expect(screen.getByText('Brak shardingu.')).toBeInTheDocument();
      expect(socket.sent.filter((sent) => sent.event === 'session:join')).toHaveLength(1);
    });

    it('keeps 3.3 when the evaluation finished before the end acknowledgement arrived', async () => {
      stubFetch({
        'GET /api/sessions/session-1/evaluation': () =>
          jsonResponse(200, {
            sessionId: 'session-1',
            overallScore: 50,
            strengths: ['S1', 'S2', 'S3'],
            improvements: ['I1', 'I2', 'I3'],
            createdAt: '2026-11-24T10:16:00.000Z',
            phases: [],
          }),
      });
      await openWithState(startedState);
      socket.respond('session:end', () => {
        // The offline evaluator can finish before the server sends the acknowledgement.
        socket.emitFromServer('session:status', { status: 'EVALUATING' });
        socket.emitFromServer('session:status', { status: 'COMPLETED' });
        return { ...startedState, status: 'EVALUATING', endedAt: '2026-11-24T10:05:00.000Z' };
      });

      fireEvent.click(await screen.findByRole('button', { name: 'Zakończ' }));
      fireEvent.click(screen.getByRole('button', { name: 'Zakończ i oceń' }));

      expect(await screen.findByText('50')).toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: 'Oceniamy Twoją sesję' })).not.toBeInTheDocument();
    });

    it('shows 3.4 when the evaluation fails', async () => {
      await openWithState({ ...startedState, status: 'EVALUATING' });
      await screen.findByRole('heading', { name: 'Oceniamy Twoją sesję' });

      act(() => socket.emitFromServer('session:status', { status: 'EVALUATION_FAILED' }));

      expect(screen.getByRole('heading', { name: 'Nie udało się ocenić sesji' })).toBeInTheDocument();
    });

    it('goes from 3.4 to 3.2 after "Oceń ponownie" and session:status, then to 3.3 (007/A10)', async () => {
      stubFetch({
        'POST /api/sessions/session-1/evaluation': () => new Response(null, { status: 202 }),
        'GET /api/sessions/session-1/evaluation': () => jsonResponse(200, RETRIED_RESULT),
      });
      await openWithState({ ...startedState, status: 'EVALUATION_FAILED' });
      const button = await screen.findByRole('button', { name: 'Oceń ponownie' });

      fireEvent.click(button);
      // After the 202 the button stays blocked until the server sends the new status.
      await waitFor(() => expect(button).toBeDisabled());
      act(() => socket.emitFromServer('session:status', { status: 'EVALUATING' }));

      expect(screen.getByRole('heading', { name: 'Oceniamy Twoją sesję' })).toBeInTheDocument();
      act(() => socket.emitFromServer('session:status', { status: 'COMPLETED' }));
      expect(await screen.findByText('75')).toBeInTheDocument();
    });

    it('shows 3.4 with "Oceń ponownie" again when the retry failed before its acknowledgement arrived', async () => {
      let accept: (response: Response) => void = () => {};
      stubFetch({
        'POST /api/sessions/session-1/evaluation': () => new Promise<Response>((resolve) => (accept = resolve)),
      });
      await openWithState({ ...startedState, status: 'EVALUATION_FAILED' });
      fireEvent.click(await screen.findByRole('button', { name: 'Oceń ponownie' }));

      act(() => socket.emitFromServer('session:status', { status: 'EVALUATING' }));
      act(() => socket.emitFromServer('session:status', { status: 'EVALUATION_FAILED' }));
      await act(() => Promise.resolve(accept(new Response(null, { status: 202 }))));

      expect(screen.getByRole('heading', { name: 'Nie udało się ocenić sesji' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Oceń ponownie' })).toBeEnabled();
    });
  });
});
