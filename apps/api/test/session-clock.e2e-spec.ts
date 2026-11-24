import { INestApplication } from '@nestjs/common';
import { io, Socket } from 'socket.io-client';
import request from 'supertest';
import { App } from 'supertest/types';
import { seedTasks } from '../src/catalog/seed-tasks';
import { SessionClock } from '../src/harness/session-clock';
import { PrismaService } from '../src/prisma/prisma.service';
import { LiveBoardStore } from '../src/sessions/live-board.store';
import { SessionStateStore } from '../src/sessions/session-state.store';
import { createTestApp, FakeClock } from './test-app';
import { registerUser, TestUser } from './users';

interface Ack<T = unknown> {
  ok: boolean;
  data?: T;
  error?: { code: string; message: string };
}

interface StateData {
  status: string;
  endedAt: string | null;
  agentThinking: boolean;
}

const MINUTE = 60_000;

/**
 * Session clock, end and resume (spec 005/R15 to R18) over WebSocket,
 * with real PostgreSQL and Redis, a fake LLM and a fake clock.
 */
describe('Session clock, end and resume', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const clock = new FakeClock();
  const sockets: Socket[] = [];

  beforeAll(async () => {
    app = await startApp();
    prisma = app.get(PrismaService);
    await seedTasks(prisma);
  });

  afterEach(() => {
    sockets.splice(0).forEach((socket) => socket.disconnect());
  });

  afterAll(async () => {
    await app.close();
  });

  async function startApp(): Promise<INestApplication<App>> {
    const instance = await createTestApp(clock);
    await instance.listen(0, '127.0.0.1');
    return instance;
  }

  async function connect(user: TestUser, to = app): Promise<Socket> {
    const socket = io(await to.getUrl(), {
      transports: ['websocket'],
      reconnection: false,
      extraHeaders: { Cookie: user.cookie },
    });
    sockets.push(socket);
    await new Promise<void>((resolve, reject) => {
      socket.once('connect', () => resolve());
      socket.once('connect_error', reject);
    });
    return socket;
  }

  function send<T = unknown>(socket: Socket, event: string, payload?: unknown): Promise<Ack<T>> {
    return payload === undefined
      ? (socket.emitWithAck(event) as Promise<Ack<T>>)
      : (socket.emitWithAck(event, payload) as Promise<Ack<T>>);
  }

  /** Resolves with the next `event` whose payload matches `accept`. */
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

  const fromAgent = (message: { role: string }) => message.role === 'AGENT';

  /**
   * One request and its acknowledgement. Events emitted before it arrive
   * before the acknowledgement, so a test can check that nothing came.
   */
  async function roundTrip(socket: Socket): Promise<void> {
    await send(socket, 'session:join', { sessionId: 'not-a-session' });
  }

  /** Collects every `event` the socket gets. */
  function record<T>(socket: Socket, event: string): T[] {
    const seen: T[] = [];
    socket.on(event, (payload: T) => seen.push(payload));
    return seen;
  }

  async function createdSession(user: TestUser): Promise<string> {
    const response = await request(app.getHttpServer())
      .post('/api/sessions')
      .set('Cookie', user.cookie)
      .send({ mode: 'SYSTEM_DESIGN', level: 'MID' })
      .expect(201);
    return (response.body as { id: string }).id;
  }

  /** A started session; the deadline is 15 minutes from now. `withAnswer` adds one user message. */
  async function startedSession(withAnswer: boolean): Promise<{ user: TestUser; socket: Socket; sessionId: string }> {
    const user = await registerUser(app);
    const sessionId = await createdSession(user);
    const socket = await connect(user);
    await send(socket, 'session:join', { sessionId });
    const firstQuestion = next(socket, 'message:new', fromAgent);
    await send(socket, 'session:start');
    await firstQuestion;
    if (withAnswer) {
      const answer = next(socket, 'message:new', fromAgent);
      await send(socket, 'message:send', { text: 'Zacznę od bazy danych.' });
      await answer;
    }
    return { user, socket, sessionId };
  }

  describe('timer:warning and the deadline (005/A11)', () => {
    it('emits timer:warning with 300 seconds left 5 minutes before the deadline', async () => {
      const { socket } = await startedSession(true);
      const warnings = record<{ secondsLeft: number }>(socket, 'timer:warning');

      clock.advance(10 * MINUTE - 1_000);
      await roundTrip(socket);
      expect(warnings).toEqual([]);
      const warning = next(socket, 'timer:warning');
      clock.advance(1_000);

      expect(await warning).toEqual({ secondsLeft: 300 });
    });

    it('sets EVALUATING at the deadline, ends the phase and clears the live state', async () => {
      const { socket, sessionId } = await startedSession(true);
      const status = next(socket, 'session:status');

      clock.advance(15 * MINUTE);

      expect(await status).toEqual({ status: 'EVALUATING' });
      const stored = await prisma.session.findUniqueOrThrow({ where: { id: sessionId }, include: { phases: true } });
      // The evaluation (T12) runs in the background and may have finished already.
      expect(['EVALUATING', 'COMPLETED']).toContain(stored.status);
      expect(stored.endedAt?.getTime()).toBe(clock.now());
      expect(stored.phases.map((phase) => phase.status)).toEqual(['DONE']);
      expect(stored.phases[0]?.endedAt?.getTime()).toBe(clock.now());
      expect(await app.get(SessionStateStore).get(sessionId)).toBeUndefined();
    });

    it('sets ABANDONED at the deadline when the session has no user message and no board element', async () => {
      const { socket, sessionId } = await startedSession(false);
      const status = next(socket, 'session:status');

      clock.advance(15 * MINUTE);

      expect(await status).toEqual({ status: 'ABANDONED' });
      expect((await prisma.session.findUniqueOrThrow({ where: { id: sessionId } })).status).toBe('ABANDONED');
    });

    it('sets EVALUATING when the board has an element but the user sent no message', async () => {
      const { socket, sessionId } = await startedSession(false);
      await prisma.sessionPhase.updateMany({
        where: { sessionId },
        data: { board: { nodes: [{ id: 'n1', type: 'db', position: { x: 0, y: 0 }, data: {} }], edges: [] } },
      });
      const status = next(socket, 'session:status');

      clock.advance(15 * MINUTE);

      expect(await status).toEqual({ status: 'EVALUATING' });
    });
  });

  describe('session:end (005/A11)', () => {
    it('ends the session: EVALUATING in the acknowledgement and in session:status', async () => {
      const { socket, sessionId } = await startedSession(true);
      const status = next(socket, 'session:status');

      const ack = await send<StateData>(socket, 'session:end');

      expect(ack.ok).toBe(true);
      expect(ack.data).toMatchObject({ endedAt: new Date(clock.now()).toISOString(), agentThinking: false });
      // The acknowledgement is read after the evaluation (T12) started; a fast evaluation may have finished.
      expect(['EVALUATING', 'COMPLETED']).toContain(ack.data?.status);
      expect(await status).toEqual({ status: 'EVALUATING' });
      // The evaluation (T12) runs in the background and may have finished already.
      expect(['EVALUATING', 'COMPLETED']).toContain((await prisma.session.findUniqueOrThrow({ where: { id: sessionId } })).status);
    });

    it('gives ABANDONED for an empty session', async () => {
      const { socket } = await startedSession(false);

      const ack = await send<StateData>(socket, 'session:end');

      expect(ack.data?.status).toBe('ABANDONED');
    });

    it('gives INVALID_STATE for a second end, and the deadline later emits nothing', async () => {
      const { socket } = await startedSession(true);
      const evaluated = next<{ status: string }>(socket, 'session:status', ({ status }) => status === 'COMPLETED');
      await send(socket, 'session:end');
      // The evaluation of the first end (T12) emits COMPLETED; nothing comes after it.
      await evaluated;
      const statuses = record(socket, 'session:status');
      const warnings = record(socket, 'timer:warning');

      const second = await send(socket, 'session:end');
      clock.advance(15 * MINUTE);
      await roundTrip(socket);

      expect(second.error?.code).toBe('INVALID_STATE');
      expect(statuses).toEqual([]);
      expect(warnings).toEqual([]);
    });

    it('gives VALIDATION_FAILED for a payload with fields, and the session continues', async () => {
      const { socket, sessionId } = await startedSession(true);

      const ack = await send(socket, 'session:end', { reason: 'bored' });

      expect(ack.error?.code).toBe('VALIDATION_FAILED');
      expect((await prisma.session.findUniqueOrThrow({ where: { id: sessionId } })).status).toBe('IN_PROGRESS');
    });

    it('gives INVALID_STATE for a CREATED session and before session:join', async () => {
      const user = await registerUser(app);
      const sessionId = await createdSession(user);
      const socket = await connect(user);

      const beforeJoin = await send(socket, 'session:end');
      await send(socket, 'session:join', { sessionId });
      const beforeStart = await send(socket, 'session:end');

      expect(beforeJoin.error?.code).toBe('INVALID_STATE');
      expect(beforeStart.error?.code).toBe('INVALID_STATE');
    });
  });

  describe('with the board and the account', () => {
    it('saves the live board before the end, so a board element is not ABANDONED, and clears the live board', async () => {
      const { socket, sessionId } = await startedSession(false);
      const state = await send<{ phases: { id: string; boardVersion: number }[] }>(socket, 'session:join', { sessionId });
      const phase = state.data?.phases[0];
      const update = await send(socket, 'board:update', {
        phaseId: phase?.id,
        version: (phase?.boardVersion ?? 0) + 1,
        nodes: [{ id: 'n1', type: 'db', position: { x: 0, y: 0 }, data: { text: 'Postgres' } }],
        edges: [],
      });
      expect(update.ok).toBe(true);

      const ack = await send<StateData>(socket, 'session:end');

      // Not ABANDONED. The evaluation (T12) may have finished before the acknowledgement.
      expect(['EVALUATING', 'COMPLETED']).toContain(ack.data?.status);
      const stored = await prisma.sessionPhase.findFirstOrThrow({ where: { sessionId } });
      expect(stored.board).toMatchObject({ nodes: [{ id: 'n1' }] });
      expect(await app.get(LiveBoardStore).getAll(sessionId)).toEqual(new Map());
    });

    it('stops the session timers when the account is deleted', async () => {
      const { user, sessionId } = await startedSession(true);
      const cancel = jest.spyOn(app.get(SessionClock), 'cancel');

      await request(app.getHttpServer()).delete('/api/users/me').set('Cookie', user.cookie).expect(204);

      expect(cancel).toHaveBeenCalledWith(sessionId);
      cancel.mockRestore();
    });
  });

  describe('API restart (005/A12)', () => {
    it('rebuilds the warning and the deadline from Redis in a new app instance', async () => {
      const { user, sessionId } = await startedSession(true);
      const deadlineAt = (await app.get(SessionStateStore).get(sessionId))?.deadlineAt;
      await app.close();
      app = await startApp();
      prisma = app.get(PrismaService);
      const socket = await connect(user);
      const joined = await send<{ deadlineAt: string; status: string }>(socket, 'session:join', { sessionId });
      expect(joined.data).toMatchObject({ status: 'IN_PROGRESS', deadlineAt: new Date(deadlineAt ?? 0).toISOString() });
      const warning = next(socket, 'timer:warning');
      const status = next(socket, 'session:status');

      clock.advance(10 * MINUTE);
      expect(await warning).toEqual({ secondsLeft: 300 });
      clock.advance(5 * MINUTE);

      expect(await status).toEqual({ status: 'EVALUATING' });
    });

    it('rebuilds the deadline from PostgreSQL when Redis lost the live state', async () => {
      const { user, sessionId } = await startedSession(true);
      await app.get(SessionStateStore).delete(sessionId);
      await app.close();
      app = await startApp();
      prisma = app.get(PrismaService);
      const socket = await connect(user);
      await send(socket, 'session:join', { sessionId });
      const status = next(socket, 'session:status');

      clock.advance(15 * MINUTE);

      expect(await status).toEqual({ status: 'EVALUATING' });
    });

    it('starts with the PostgreSQL deadline when a session has no live state and no active phase', async () => {
      const { user, sessionId } = await startedSession(true);
      await app.get(SessionStateStore).delete(sessionId);
      await prisma.sessionPhase.updateMany({ where: { sessionId }, data: { status: 'DONE' } });
      await app.close();

      app = await startApp();
      prisma = app.get(PrismaService);
      const socket = await connect(user);
      await send(socket, 'session:join', { sessionId });
      const status = next(socket, 'session:status');
      clock.advance(15 * MINUTE);

      expect(await status).toEqual({ status: 'EVALUATING' });
    });

    it('ends a session whose deadline passed while the API was down', async () => {
      const { sessionId } = await startedSession(true);
      await app.close();
      clock.advance(20 * MINUTE);

      app = await startApp();
      clock.advance(0);
      // Closing waits for the ends that run.
      await app.close();
      app = await startApp();
      prisma = app.get(PrismaService);

      const stored = await prisma.session.findUniqueOrThrow({ where: { id: sessionId } });
      // The close stops the evaluation that the end started (T12), unless it already finished.
      expect(['EVALUATING', 'COMPLETED']).toContain(stored.status);
      expect(stored.endedAt?.getTime()).toBe(clock.now());
    });
  });
});
