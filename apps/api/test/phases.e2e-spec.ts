import { INestApplication } from '@nestjs/common';
import { io, Socket } from 'socket.io-client';
import request from 'supertest';
import { App } from 'supertest/types';
import { seedTasks } from '../src/catalog/seed-tasks';
import { SessionClock } from '../src/harness/session-clock';
import { FakeLlmClient, interviewerReply } from '../src/llm/fake-llm.client';
import { PrismaService } from '../src/prisma/prisma.service';
import { SessionsService } from '../src/sessions/sessions.service';
import { createTestApp, FakeClock, FixedRandom } from './test-app';
import { registerUser, TestUser } from './users';

interface Ack<T = unknown> {
  ok: boolean;
  data?: T;
  error?: { code: string; message: string };
}

interface PhaseData {
  id: string;
  order: number;
  key: string;
  name: string;
  status: string;
  board: { nodes: unknown[]; edges: unknown[] };
  boardVersion: number;
  startedAt: string | null;
  endsAt: string | null;
  endedAt: string | null;
}

interface StateData {
  status: string;
  phases: PhaseData[];
  pendingPhaseProposal: { nextPhase: { id: string; key: string; name: string } } | null;
}

interface MessageEvent {
  role: 'USER' | 'AGENT';
  text: string;
}

const second = 1000;
const minute = 60 * second;

describe('Phase changes and silence over WebSocket (real PostgreSQL and Redis, fake clock and LLM)', () => {
  let app: INestApplication<App>;
  let url: string;
  let prisma: PrismaService;
  const clock = new FakeClock();
  const llm = new FakeLlmClient();
  const sockets: Socket[] = [];

  async function startApp(): Promise<INestApplication<App>> {
    const instance = await createTestApp(clock, { llm, random: new FixedRandom(0) });
    await instance.listen(0, '127.0.0.1');
    url = await instance.getUrl();
    return instance;
  }

  beforeAll(async () => {
    app = await startApp();
    prisma = app.get(PrismaService);
    await seedTasks(prisma);
  });

  /** Sessions of this suite that may still run. */
  const running: { socket: Socket; sessionId: string }[] = [];

  afterEach(async () => {
    // An ended session has no timers left, so it takes no turn (and no queued answer) in a later test.
    const ended = running.splice(0);
    for (const { socket, sessionId } of ended) {
      if (socket.connected) await send(socket, 'session:end');
      else await app.get(SessionClock).end(sessionId);
    }
    await clock.settle();
    // The evaluation runs in the background: wait for it, so its call takes no answer queued by a later test.
    const ids = ended.map(({ sessionId }) => sessionId);
    for (let attempt = 0; attempt < 100; attempt += 1) {
      if ((await prisma.session.count({ where: { id: { in: ids }, status: 'EVALUATING' } })) === 0) break;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    sockets.splice(0).forEach((socket) => socket.disconnect());
  });

  afterAll(async () => {
    await app.close();
  });

  function send<T = unknown>(socket: Socket, event: string, payload?: unknown): Promise<Ack<T>> {
    return payload === undefined
      ? (socket.emitWithAck(event) as Promise<Ack<T>>)
      : (socket.emitWithAck(event, payload) as Promise<Ack<T>>);
  }

  function next<T>(socket: Socket, event: string, accept: (payload: T) => boolean = () => true): Promise<T> {
    return new Promise((resolve) => {
      const listener = (payload: T) => {
        if (!accept(payload)) return;
        socket.off(event, listener);
        resolve(payload);
      };
      socket.on(event, listener);
    });
  }

  /** Records every payload of an event from now on. */
  function collect<T>(socket: Socket, event: string): T[] {
    const items: T[] = [];
    socket.on(event, (payload: T) => items.push(payload));
    return items;
  }

  const thinkingOff = (socket: Socket) => next<{ active: boolean }>(socket, 'agent:thinking', (payload) => !payload.active);
  const agentMessage = (socket: Socket) => next<MessageEvent>(socket, 'message:new', (message) => message.role === 'AGENT');

  async function connect(user: TestUser): Promise<Socket> {
    const socket = io(url, { transports: ['websocket'], reconnection: false, extraHeaders: { Cookie: user.cookie } });
    sockets.push(socket);
    await new Promise<void>((resolve, reject) => {
      socket.once('connect', () => resolve());
      socket.once('connect_error', reject);
    });
    return socket;
  }

  /** A started session; the first agent question was answered. */
  async function startedSession(
    mode = 'PRODUCT_DECOMPOSITION',
  ): Promise<{ user: TestUser; socket: Socket; sessionId: string; phases: PhaseData[] }> {
    const user = await registerUser(app);
    const created = await request(app.getHttpServer())
      .post('/api/sessions')
      .set('Cookie', user.cookie)
      .send({ mode, level: 'MID' })
      .expect(201);
    const sessionId = (created.body as { id: string }).id;
    const socket = await connect(user);
    await send(socket, 'session:join', { sessionId });
    const done = thinkingOff(socket);
    const started = await send<StateData>(socket, 'session:start');
    await done;
    running.push({ socket, sessionId });
    return { user, socket, sessionId, phases: started.data?.phases ?? [] };
  }

  /** Moves the fake clock and waits for the turns it started. */
  async function advance(milliseconds: number): Promise<void> {
    clock.advance(milliseconds);
    await clock.settle();
  }

  /** Moves the clock to the end of the first phase in two steps, so the silence turn ends first. */
  async function untilFirstPhaseEnds(socket: Socket): Promise<{ nextPhase: { id: string; key: string; name: string } }> {
    const proposed = next<{ nextPhase: { id: string; key: string; name: string } }>(socket, 'phase:proposed');
    await advance(2 * minute);
    await advance(13 * minute);
    return proposed;
  }

  describe('proposal (005/A10, R13)', () => {
    it('the phase timer proposes the next phase: phase:proposed, and session:join returns it', async () => {
      const { socket, sessionId, phases } = await startedSession();
      const nextPhase = { id: phases[1]?.id, key: 'ui', name: 'Projekt interfejsu' };
      const proposed = next(socket, 'phase:proposed');
      await advance(2 * minute);
      const early = collect(socket, 'phase:proposed');
      await advance(13 * minute - 2 * second);
      expect(early).toEqual([]);

      await advance(2 * second);

      expect(await proposed).toEqual({ nextPhase });
      const joined = await send<StateData>(socket, 'session:join', { sessionId });
      expect(joined.data?.pendingPhaseProposal).toEqual({ nextPhase });
    });

    it('requestPhaseChange of the interviewer proposes the next phase', async () => {
      const { socket, phases } = await startedSession();
      const proposed = next(socket, 'phase:proposed');
      llm.reply(interviewerReply('Mamy metryki, możemy iść dalej.', { requestPhaseChange: true }));

      const done = thinkingOff(socket);
      await send(socket, 'message:send', { text: 'Metryka to liczba aktywnych grup.' });
      await done;

      expect(await proposed).toEqual({ nextPhase: { id: phases[1]?.id, key: 'ui', name: 'Projekt interfejsu' } });
    });

    it('makes no proposal in the last phase', async () => {
      const { socket, sessionId } = await startedSession('PRODUCT_SENSE');
      const proposals = collect(socket, 'phase:proposed');
      llm.reply(interviewerReply('Dobrze.', { requestPhaseChange: true }));

      const done = thinkingOff(socket);
      await send(socket, 'message:send', { text: 'Skończyłem.' });
      await done;
      await advance(1 * minute);
      const joined = await send<StateData>(socket, 'session:join', { sessionId });

      expect(proposals).toEqual([]);
      expect(joined.data?.pendingPhaseProposal).toBeNull();
    });
  });

  describe('answer (005/A10, R14)', () => {
    it('accept saves the board at once, ends the phase, starts the next one with phase:changed, and the agent asks about it', async () => {
      const { socket, sessionId, phases } = await startedSession();
      const [first, second] = phases;
      const board = {
        nodes: [{ id: 'n1', type: 'user', position: { x: 0, y: 0 }, data: { text: 'Studenci' } }],
        edges: [],
      };
      expect(await send(socket, 'board:update', { phaseId: first?.id, version: 1, ...board })).toMatchObject({ ok: true });
      await untilFirstPhaseEnds(socket);
      const changed = next<{ phase: PhaseData; endsAt: string }>(socket, 'phase:changed');
      const question = agentMessage(socket);
      llm.reply(interviewerReply('Teraz ekrany. Od którego zaczniesz?'));

      const ack = await send<StateData>(socket, 'phase:respond', { accept: true });

      expect(ack.ok).toBe(true);
      expect(ack.data?.pendingPhaseProposal).toBeNull();
      expect(ack.data?.phases.map((phase) => phase.status)).toEqual(['DONE', 'ACTIVE', 'PENDING']);
      const endsAt = new Date(clock.now() + 15 * minute).toISOString();
      expect(await changed).toEqual({
        phase: expect.objectContaining({ id: second?.id, key: 'ui', status: 'ACTIVE', endsAt, boardVersion: 0 }) as unknown,
        endsAt,
      });
      // 004/A11: in PostgreSQL right after the change, without waiting 30 seconds.
      const stored = await prisma.sessionPhase.findUniqueOrThrow({ where: { id: first?.id } });
      expect({ board: stored.board, boardVersion: stored.boardVersion, status: stored.status }).toEqual({
        board,
        boardVersion: 1,
        status: 'DONE',
      });
      expect(await question).toMatchObject({ text: 'Teraz ekrany. Od którego zaczniesz?' });
      // 005/R8: the board of the earlier phase is in the context of the new phase.
      const prompt = llm.requests.at(-1)?.messages.at(-1)?.content ?? '';
      expect(prompt).toContain('Boards of earlier phases:\nPhase Product sense:');
      expect(prompt).toContain('- user: "Studenci"');
      const joined = await send<StateData>(socket, 'session:join', { sessionId });
      expect(joined.data?.phases[1]).toMatchObject({ status: 'ACTIVE', endsAt });
    });

    it('decline keeps the phase, and the next proposal comes 3 minutes later', async () => {
      const { socket, sessionId } = await startedSession();
      await untilFirstPhaseEnds(socket);

      const ack = await send<StateData>(socket, 'phase:respond', { accept: false });

      expect(ack.ok).toBe(true);
      expect(ack.data?.pendingPhaseProposal).toBeNull();
      expect(ack.data?.phases.map((phase) => phase.status)).toEqual(['ACTIVE', 'PENDING', 'PENDING']);
      const proposals = collect(socket, 'phase:proposed');
      llm.reply(interviewerReply('Dobrze, przejdźmy dalej.', { requestPhaseChange: true }));
      const done = thinkingOff(socket);
      await send(socket, 'message:send', { text: 'Jeszcze dodam metrykę.' });
      await done;
      await advance(3 * minute - 1);
      expect(proposals).toEqual([]);

      const proposed = next(socket, 'phase:proposed');
      await advance(1);

      expect(await proposed).toMatchObject({ nextPhase: { key: 'ui' } });
      const joined = await send<StateData>(socket, 'session:join', { sessionId });
      expect(joined.data?.pendingPhaseProposal).toMatchObject({ nextPhase: { key: 'ui' } });
    });

    it('keeps the proposal when the phase change fails, so the user can accept again', async () => {
      const { socket } = await startedSession();
      await untilFirstPhaseEnds(socket);
      const sessions = app.get(SessionsService);
      const failure = jest.spyOn(sessions, 'startNextPhase').mockRejectedValueOnce(new Error('database down'));

      const failed = await send<StateData>(socket, 'phase:respond', { accept: true });
      failure.mockRestore();
      const question = agentMessage(socket);
      const retried = await send<StateData>(socket, 'phase:respond', { accept: true });
      await question;

      expect(failed).toMatchObject({ ok: false, error: { code: 'INTERNAL_ERROR' } });
      expect(retried.ok).toBe(true);
      expect(retried.data?.phases.map((phase) => phase.status)).toEqual(['DONE', 'ACTIVE', 'PENDING']);
    });

    it('gives INVALID_STATE without a pending proposal, and VALIDATION_FAILED for a bad payload', async () => {
      const { socket } = await startedSession();

      expect(await send(socket, 'phase:respond', { accept: true })).toMatchObject({ ok: false, error: { code: 'INVALID_STATE' } });
      expect(await send(socket, 'phase:respond', { accept: 'yes' })).toMatchObject({
        ok: false,
        error: { code: 'VALIDATION_FAILED' },
      });
      expect(await send(socket, 'phase:respond', { accept: true, extra: 1 })).toMatchObject({
        ok: false,
        error: { code: 'VALIDATION_FAILED' },
      });
    });

    it('gives INVALID_STATE before session:join', async () => {
      const user = await registerUser(app);
      const socket = await connect(user);

      expect(await send(socket, 'phase:respond', { accept: true })).toMatchObject({ ok: false, error: { code: 'INVALID_STATE' } });
    });
  });

  describe('UI phase board (004/R2, R5)', () => {
    it('accepts screens with a title and blocks, refuses 9 blocks, and the agent reads the blocks', async () => {
      const { socket, phases } = await startedSession();
      await untilFirstPhaseEnds(socket);
      const question = agentMessage(socket);
      await send(socket, 'phase:respond', { accept: true });
      await question;
      const phaseId = phases[1]?.id;
      const screen = (blocks: unknown[]) => ({
        id: 's1',
        type: 'screen',
        position: { x: 0, y: 0 },
        data: { title: 'Mapa', blocks },
      });

      const nine = Array.from({ length: 9 }, () => ({ kind: 'text', text: 'x' }));
      expect(await send(socket, 'board:update', { phaseId, version: 1, nodes: [screen(nine)], edges: [] })).toMatchObject({
        ok: false,
        error: { code: 'VALIDATION_FAILED' },
      });
      const card = { id: 'c1', type: 'user', position: { x: 0, y: 0 }, data: { text: 'A' } };
      expect(await send(socket, 'board:update', { phaseId, version: 1, nodes: [card], edges: [] })).toMatchObject({
        ok: false,
        error: { code: 'VALIDATION_FAILED' },
      });
      const unknownKind = [{ kind: 'video', text: 'x' }];
      expect(await send(socket, 'board:update', { phaseId, version: 1, nodes: [screen(unknownKind)], edges: [] })).toMatchObject({
        ok: false,
        error: { code: 'VALIDATION_FAILED' },
      });

      const blocks = [
        { kind: 'map', text: 'Mapa sal' },
        { kind: 'button', text: 'Zarezerwuj' },
      ];
      expect(await send(socket, 'board:update', { phaseId, version: 1, nodes: [screen(blocks)], edges: [] })).toEqual({
        ok: true,
        data: { phaseId, version: 1 },
      });
      const answered = thinkingOff(socket);
      // 10 seconds after the change, but at least 20 seconds after the own turn of the phase timer.
      await advance(20 * second);
      await answered;
      expect(llm.requests.at(-1)?.messages.at(-1)?.content).toContain('- "Mapa": map "Mapa sal", button "Zarezerwuj"');
    });
  });

  describe('silence (005/A18)', () => {
    it('60 seconds without a user message or board change triggers an agent turn', async () => {
      const { socket } = await startedSession('SYSTEM_DESIGN');
      const messages = collect<MessageEvent>(socket, 'message:new');
      await advance(60 * second - 1);
      expect(messages).toEqual([]);

      const question = agentMessage(socket);
      llm.reply(interviewerReply('Jak Ci idzie?'));
      await advance(1);

      expect(await question).toMatchObject({ text: 'Jak Ci idzie?' });
      expect(llm.requests.at(-1)?.messages.at(-1)?.content).toContain('for 60 seconds');
    });
  });

  describe('API restart (005/R18)', () => {
    it('rebuilds the phase timer in a new app instance', async () => {
      const { user, sessionId } = await startedSession();
      await advance(2 * minute);
      await app.close();
      app = await startApp();
      prisma = app.get(PrismaService);
      const socket = await connect(user);
      await send(socket, 'session:join', { sessionId });
      const proposed = next(socket, 'phase:proposed');

      await advance(13 * minute);

      expect(await proposed).toMatchObject({ nextPhase: { key: 'ui' } });
    });
  });
});
