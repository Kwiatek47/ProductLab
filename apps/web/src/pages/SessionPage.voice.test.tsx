import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, vi, type Mock } from 'vitest';
import type { MessageView, SessionState } from '../api';
import { SocketError } from '../session-socket';
import { createdState, FakeSessionSocket, startedState } from '../test-helpers';
import type { Playback } from '../voice/player';
import { MicrophoneError, type Recording, type VoiceRecorder } from '../voice/recorder';
import { SessionPage } from './SessionPage';

let socket: FakeSessionSocket;

const voice = vi.hoisted(() => ({ startRecording: vi.fn(), playAudio: vi.fn() }));

vi.mock('../session-socket', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../session-socket')>()),
  openSessionSocket: () => socket,
}));

vi.mock('../voice/recorder', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../voice/recorder')>()),
  startRecording: voice.startRecording,
}));

vi.mock('../voice/player', () => ({ playAudio: voice.playAudio }));

/** A recorder that returns `recording` when it stops. */
function fakeRecorder(recording: Partial<Recording> = {}) {
  const fake: { stop: Mock<VoiceRecorder['stop']>; cancel: Mock<VoiceRecorder['cancel']> } = {
    stop: vi.fn(() =>
      Promise.resolve({
        audio: new Uint8Array([1, 2, 3]).buffer,
        mimeType: 'audio/webm;codecs=opus',
        durationMs: 2_500,
        ...recording,
      }),
    ),
    cancel: vi.fn(() => undefined),
  };
  return fake;
}

/** A playback that the test ends with `end()`, which resolves once the page handled the end. */
function fakePlayback() {
  let finish!: () => void;
  const finished = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const fake: Pick<Playback, 'finished'> & { stop: Mock<Playback['stop']>; end: () => Promise<void> } = {
    finished,
    stop: vi.fn(() => undefined),
    end: async () => {
      finish();
      await finished;
    },
  };
  return fake;
}

const voiceMessage: MessageView = {
  id: 'm2',
  role: 'USER',
  source: 'VOICE',
  text: 'Zacznę od cache.',
  createdAt: '2026-11-24T10:00:05.000Z',
};

beforeEach(() => {
  socket = new FakeSessionSocket();
  socket.respond('voice:recording', () => undefined);
  voice.startRecording.mockReset();
  voice.playAudio.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
});

async function openSession(state: SessionState = startedState) {
  socket.respond('session:join', () => state);
  render(
    <MemoryRouter initialEntries={['/sessions/session-1']}>
      <Routes>
        <Route path="/sessions/:id" element={<SessionPage />} />
      </Routes>
    </MemoryRouter>,
  );
  await act(() => socket.connect());
  return screen.findByRole('button', { name: 'Mów' });
}

function sentEvents(name: string) {
  return socket.sent.filter((sent) => sent.event === name);
}

describe('SessionPage voice (spec 006)', () => {
  it('US1: holding "Mów" records, and releasing sends the audio and shows the text with the voice label', async () => {
    const recorder = fakeRecorder();
    voice.startRecording.mockResolvedValue(recorder);
    socket.respond('voice:send', () => {
      socket.emitFromServer('message:new', voiceMessage);
      return voiceMessage;
    });
    const talk = await openSession();

    fireEvent.pointerDown(talk, { button: 0 });
    await waitFor(() => expect(talk).toHaveAttribute('aria-pressed', 'true'));
    expect(screen.getByText(/Nagrywanie/)).toBeInTheDocument();
    expect(sentEvents('voice:recording')).toEqual([{ event: 'voice:recording', payload: { active: true } }]);
    fireEvent.pointerUp(talk);

    const conversation = screen.getByRole('region', { name: 'Rozmowa' });
    expect(await within(conversation).findByText('Zacznę od cache.')).toBeInTheDocument();
    expect(within(conversation).getAllByText('z nagrania głosowego')).toHaveLength(1);
    const [sent] = sentEvents('voice:send');
    expect(sent?.payload).toEqual({
      audio: expect.any(ArrayBuffer) as unknown,
      mimeType: 'audio/webm;codecs=opus',
      durationMs: 2_500,
    });
    expect(talk).toHaveAttribute('aria-pressed', 'false');
  });

  it.each([' ', 'Enter'])('US1: records with the key "%s" while the button has focus', async (key) => {
    voice.startRecording.mockResolvedValue(fakeRecorder());
    socket.respond('voice:send', () => voiceMessage);
    const talk = await openSession();

    fireEvent.keyDown(talk, { key });
    await waitFor(() => expect(talk).toHaveAttribute('aria-pressed', 'true'));
    fireEvent.keyUp(talk, { key });

    await waitFor(() => expect(sentEvents('voice:send')).toHaveLength(1));
  });

  it('R1: stops and sends the recording after 60 seconds', async () => {
    const recorder = fakeRecorder({ durationMs: 60_000 });
    voice.startRecording.mockResolvedValue(recorder);
    socket.respond('voice:send', () => voiceMessage);
    const talk = await openSession();
    // After the page opened: findBy and waitFor need real timers, so promises are flushed with act.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

    fireEvent.pointerDown(talk, { button: 0 });
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(talk).toHaveAttribute('aria-pressed', 'true');
    await act(() => vi.advanceTimersByTimeAsync(59_999));
    expect(recorder.stop).not.toHaveBeenCalled();
    await act(() => vi.advanceTimersByTimeAsync(1));

    expect(recorder.stop).toHaveBeenCalledTimes(1);
    expect(sentEvents('voice:send')).toHaveLength(1);
    fireEvent.pointerUp(talk);
    expect(recorder.stop).toHaveBeenCalledTimes(1);
  });

  it('R4: disables "Mów" while the agent thinks', async () => {
    const talk = await openSession({ ...startedState, agentThinking: true });

    expect(talk).toBeDisabled();
    act(() => socket.emitFromServer('agent:thinking', { active: false }));
    expect(talk).toBeEnabled();
  });

  it('R8: plays the first agent answer after "Zaczynamy" in a session joined before its start (T24)', async () => {
    voice.playAudio.mockReturnValue(fakePlayback());
    socket.respond('session:join', () => ({ ...createdState, voiceOutput: true, voiceAvailable: true }));
    socket.respond('session:start', () => startedState);
    render(
      <MemoryRouter initialEntries={['/sessions/session-1']}>
        <Routes>
          <Route path="/sessions/:id" element={<SessionPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await act(() => socket.connect());
    fireEvent.click(await screen.findByRole('button', { name: 'Zaczynamy' }));
    const audio = new Uint8Array([7]).buffer;

    // The server sends session:status before the first turn; its audio can come before the start acknowledgement.
    act(() => {
      socket.emitFromServer('session:status', { status: 'IN_PROGRESS' });
      socket.emitFromServer('agent:audio', { messageId: 'm1', audio, mimeType: 'audio/mpeg' });
    });

    expect(voice.playAudio).toHaveBeenCalledWith(audio, 'audio/mpeg');
  });

  it('US2, R4: plays agent audio in order, shows "Agent mówi" and disables "Mów" until it ends', async () => {
    const first = fakePlayback();
    const second = fakePlayback();
    voice.playAudio.mockReturnValueOnce(first).mockReturnValueOnce(second);
    const talk = await openSession();
    const audio = new Uint8Array([9]).buffer;

    act(() => {
      socket.emitFromServer('agent:audio', { messageId: 'm1', audio, mimeType: 'audio/mpeg' });
      socket.emitFromServer('agent:audio', { messageId: 'm3', audio, mimeType: 'audio/mpeg' });
    });

    expect(voice.playAudio).toHaveBeenCalledTimes(1);
    expect(voice.playAudio).toHaveBeenCalledWith(audio, 'audio/mpeg');
    expect(screen.getByText('Agent mówi')).toBeInTheDocument();
    expect(talk).toBeDisabled();
    await act(() => first.end());
    expect(voice.playAudio).toHaveBeenCalledTimes(2);
    await act(() => second.end());
    expect(screen.queryByText('Agent mówi')).not.toBeInTheDocument();
    expect(talk).toBeEnabled();
  });

  it('R5: plays no agent audio that arrives while the user records', async () => {
    voice.startRecording.mockResolvedValue(fakeRecorder());
    socket.respond('voice:send', () => voiceMessage);
    const talk = await openSession();

    fireEvent.pointerDown(talk, { button: 0 });
    await waitFor(() => expect(talk).toHaveAttribute('aria-pressed', 'true'));
    act(() => socket.emitFromServer('agent:audio', { messageId: 'm1', audio: new ArrayBuffer(1), mimeType: 'audio/mpeg' }));
    fireEvent.pointerUp(talk);
    await waitFor(() => expect(sentEvents('voice:send')).toHaveLength(1));

    expect(voice.playAudio).not.toHaveBeenCalled();
    voice.playAudio.mockReturnValue(fakePlayback());
    act(() => socket.emitFromServer('agent:audio', { messageId: 'm3', audio: new ArrayBuffer(1), mimeType: 'audio/mpeg' }));
    expect(voice.playAudio).toHaveBeenCalledTimes(1);
  });

  it('R5: tells the server that the recording ended when sending it fails on the client', async () => {
    voice.startRecording.mockResolvedValue(fakeRecorder());
    const talk = await openSession();

    fireEvent.pointerDown(talk, { button: 0 });
    await waitFor(() => expect(talk).toHaveAttribute('aria-pressed', 'true'));
    fireEvent.pointerUp(talk);

    expect(await screen.findByText(/Nie udało się wysłać nagrania/)).toBeInTheDocument();
    expect(sentEvents('voice:recording').map((sent) => sent.payload)).toEqual([{ active: true }, { active: false }]);
  });

  it('R7: shows an error after VOICE_FAILED, and the text field still works', async () => {
    voice.startRecording.mockResolvedValue(fakeRecorder());
    socket.respond('voice:send', () => {
      throw new SocketError('VOICE_FAILED', 'No speech was recognised');
    });
    const talk = await openSession();

    fireEvent.pointerDown(talk, { button: 0 });
    await waitFor(() => expect(talk).toHaveAttribute('aria-pressed', 'true'));
    fireEvent.pointerUp(talk);

    expect(await screen.findByText(/Nie udało się rozpoznać nagrania/)).toBeInTheDocument();
    expect(screen.getByLabelText('Twoja odpowiedź')).toBeEnabled();
    expect(talk).toBeEnabled();
  });

  it('explains how to allow the microphone when the permission is refused, and sends no event', async () => {
    voice.startRecording.mockRejectedValue(new MicrophoneError(true));
    const talk = await openSession();

    fireEvent.pointerDown(talk, { button: 0 });

    expect(await screen.findByText(/Brak dostępu do mikrofonu/)).toBeInTheDocument();
    expect(sentEvents('voice:recording')).toEqual([]);
    expect(sentEvents('voice:send')).toEqual([]);
    expect(screen.getByLabelText('Twoja odpowiedź')).toBeEnabled();
  });

  it('cancels a press that ends before the recording starts, without sending audio', async () => {
    let resolveStart!: (recorder: VoiceRecorder) => void;
    voice.startRecording.mockReturnValue(
      new Promise<VoiceRecorder>((resolve) => {
        resolveStart = resolve;
      }),
    );
    const recorder = fakeRecorder();
    const talk = await openSession();

    fireEvent.pointerDown(talk, { button: 0 });
    fireEvent.pointerUp(talk);
    resolveStart(recorder);

    await waitFor(() => expect(recorder.cancel).toHaveBeenCalled());
    expect(sentEvents('voice:send')).toEqual([]);
    expect(sentEvents('voice:recording')).toEqual([]);
    expect(screen.getByText(/Przytrzymaj „Mów”/)).toBeInTheDocument();
  });

  it('shows that recordings are not stored, and keeps nothing in the browser storage', async () => {
    voice.startRecording.mockResolvedValue(fakeRecorder());
    socket.respond('voice:send', () => voiceMessage);
    const talk = await openSession();

    fireEvent.pointerDown(talk, { button: 0 });
    await waitFor(() => expect(talk).toHaveAttribute('aria-pressed', 'true'));
    fireEvent.pointerUp(talk);
    await waitFor(() => expect(sentEvents('voice:send')).toHaveLength(1));

    expect(screen.getByText('Nie przerwiesz agenta, gdy mówi. Nagrań nie zapisujemy, tylko tekst.')).toBeInTheDocument();
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });

  describe('speaker switch (R8)', () => {
    it('turns the agent voice off: sends voice:output, changes the label and plays no audio', async () => {
      socket.respond('voice:output', (payload) => payload);
      await openSession();
      const speaker = screen.getByRole('button', { name: 'Głos agenta włączony' });

      fireEvent.click(speaker);

      expect(await screen.findByRole('button', { name: 'Głos agenta wyłączony' })).toHaveAttribute(
        'aria-pressed',
        'false',
      );
      expect(sentEvents('voice:output')).toEqual([{ event: 'voice:output', payload: { enabled: false } }]);
      act(() => socket.emitFromServer('agent:audio', { messageId: 'm1', audio: new ArrayBuffer(1), mimeType: 'audio/mpeg' }));
      expect(voice.playAudio).not.toHaveBeenCalled();
    });

    it('stops the audio that plays when the voice is turned off', async () => {
      const playback = fakePlayback();
      voice.playAudio.mockReturnValue(playback);
      socket.respond('voice:output', (payload) => payload);
      await openSession();
      act(() => socket.emitFromServer('agent:audio', { messageId: 'm1', audio: new ArrayBuffer(1), mimeType: 'audio/mpeg' }));

      fireEvent.click(screen.getByRole('button', { name: 'Głos agenta włączony' }));

      await waitFor(() => expect(playback.stop).toHaveBeenCalled());
      expect(screen.queryByText('Agent mówi')).not.toBeInTheDocument();
    });

    it('is not shown when the session is no longer in progress', async () => {
      socket.respond('session:join', () => ({ ...startedState, status: 'EVALUATING' }));
      render(
        <MemoryRouter initialEntries={['/sessions/session-1']}>
          <Routes>
            <Route path="/sessions/:id" element={<SessionPage />} />
          </Routes>
        </MemoryRouter>,
      );
      await act(() => socket.connect());

      expect(screen.queryByRole('button', { name: /Głos agenta/ })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Mów' })).not.toBeInTheDocument();
    });

    it('shows the switch off when the joined state has the voice off', async () => {
      await openSession({ ...startedState, voiceOutput: false });

      expect(screen.getByRole('button', { name: 'Głos agenta wyłączony' })).toBeInTheDocument();
    });
  });

  it('drops a running recording and disables "Mów" and the speaker switch while the connection is lost', async () => {
    const recorder = fakeRecorder();
    voice.startRecording.mockResolvedValue(recorder);
    const talk = await openSession();
    fireEvent.pointerDown(talk, { button: 0 });
    await waitFor(() => expect(talk).toHaveAttribute('aria-pressed', 'true'));

    act(() => socket.emitFromServer('disconnect'));
    fireEvent.pointerUp(talk);

    expect(recorder.cancel).toHaveBeenCalled();
    expect(recorder.stop).not.toHaveBeenCalled();
    expect(sentEvents('voice:send')).toEqual([]);
    expect(screen.getByRole('button', { name: 'Mów' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Mów' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: 'Głos agenta włączony' })).toBeDisabled();
  });

  it('stops the agent voice and removes "Mów" when the session ends', async () => {
    const playback = fakePlayback();
    voice.playAudio.mockReturnValue(playback);
    await openSession();
    act(() => socket.emitFromServer('agent:audio', { messageId: 'm1', audio: new ArrayBuffer(1), mimeType: 'audio/mpeg' }));

    act(() => socket.emitFromServer('session:status', { status: 'EVALUATING' }));

    expect(playback.stop).toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Mów' })).not.toBeInTheDocument();
    act(() => socket.emitFromServer('agent:audio', { messageId: 'm2', audio: new ArrayBuffer(1), mimeType: 'audio/mpeg' }));
    expect(voice.playAudio).toHaveBeenCalledTimes(1);
  });

  it('disables "Mów" and the speaker switch with an explanation when the server has no voice', async () => {
    const talk = await openSession({ ...startedState, voiceAvailable: false });

    expect(talk).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Głos agenta włączony' })).toBeDisabled();
    expect(screen.getByText(/Odpowiedź głosem jest niedostępna/)).toBeInTheDocument();
  });
});
