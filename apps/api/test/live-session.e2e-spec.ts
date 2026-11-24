import { INestApplication } from '@nestjs/common';
import { io, Socket } from 'socket.io-client';
import request from 'supertest';
import { App } from 'supertest/types';
import { seedTasks } from '../src/catalog/seed-tasks';
import { FALLBACK_SENTENCES } from '../src/harness/interviewer';
import { deferred, FakeLlmClient, interviewerReply } from '../src/llm/fake-llm.client';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, FakeClock } from './test-app';
import { registerUser, TestUser } from './users';

interface Ack<T = unknown> {
  ok: boolean;
  data?: T;
  error?: { code: string; message: string };
}

interface MessageEvent {
  id: string;
  role: 'USER' | 'AGENT';
  source: 'TEXT' | 'VOICE';
  text: string;
  createdAt: string;
}

interface StateData {
  id: string;
  status: string;
  startedAt: string | null;
  deadlineAt: string | null;
  task: Record<string, unknown>;
  phases: { status: string; startedAt: string | null; endsAt: string | null }[];
  messages: MessageEvent[];
  agentThinking: boolean;
}

describe('Live session over WebSocket (real PostgreSQL and Redis, fake LLM)', () => {
  let app: INestApplication<App>;
  let url: string;
  let prisma: PrismaService;
  const clock = new FakeClock();
  const llm = new FakeLlmClient();
  const sockets: Socket[] = [];

  beforeAll(async () => {
    app = await createTestApp(clock, { llm });
    await app.listen(0, '127.0.0.1');
    url = await app.getUrl();
    prisma = app.get(PrismaService);
    await seedTasks(prisma);
  });

  afterEach(() => {
    sockets.splice(0).forEach((socket) => socket.disconnect());
  });

  afterAll(async () => {
    await app.close();
  });

  async function connect(user: TestUser): Promise<Socket> {
    const socket = io(url, { transports: ['websocket'], reconnection: false, extraHeaders: { Cookie: user.cookie } });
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

  const agentMessage = (message: MessageEvent) => message.role === 'AGENT';

  async function createdSession(user: TestUser): Promise<string> {
    const response = await request(app.getHttpServer())
      .post('/api/sessions')
      .set('Cookie', user.cookie)
      .send({ mode: 'SYSTEM_DESIGN', level: 'MID' })
      .expect(201);
    return (response.body as { id: string }).id;
  }

  /** A user with a started session: joined, first agent question received. */
  async function startedSession(): Promise<{ socket: Socket; sessionId: string }> {
    const user = await registerUser(app);
    const sessionId = await createdSession(user);
    const socket = await connect(user);
    await send(socket, 'session:join', { sessionId });
    const firstQuestion = next<MessageEvent>(socket, 'message:new', agentMessage);
    await send(socket, 'session:start');
    await firstQuestion;
    return { socket, sessionId };
  }

  describe('session:join', () => {
    it('gives NOT_FOUND for a session of another user', async () => {
      const owner = await registerUser(app);
      const sessionId = await createdSession(owner);
      const socket = await connect(await registerUser(app));

      const ack = await send(socket, 'session:join', { sessionId });

      expect(ack).toEqual({ ok: false, error: { code: 'NOT_FOUND', message: 'Session not found' } });
    });

    it('returns the full state of an own session, without the hidden notes', async () => {
      const user = await registerUser(app);
      const sessionId = await createdSession(user);
      const socket = await connect(user);

      const ack = await send<StateData>(socket, 'session:join', { sessionId });

      expect(ack.ok).toBe(true);
      expect(ack.data).toMatchObject({
        id: sessionId,
        status: 'CREATED',
        mode: 'SYSTEM_DESIGN',
        level: 'MID',
        language: 'PL',
        liveNotes: true,
        startedAt: null,
        deadlineAt: null,
        totalSeconds: 900,
        phases: [{ key: 'system_design', status: 'PENDING', board: { nodes: [], edges: [] }, boardVersion: 0 }],
        messages: [],
        requirements: [],
        observations: [],
        pendingPhaseProposal: null,
        agentThinking: false,
      });
      expect(Object.keys(ack.data?.task ?? {}).sort()).toEqual(['id', 'number', 'text', 'title']);
    });

    it.each([
      ['no payload', undefined],
      ['a string', 'abc'],
      ['an unknown field', { sessionId: 'abc', extra: 1 }],
      ['an empty id', { sessionId: '' }],
    ])('gives VALIDATION_FAILED for %s', async (_name, payload) => {
      const socket = await connect(await registerUser(app));

      const ack = await send(socket, 'session:join', payload);

      expect(ack.error?.code).toBe('VALIDATION_FAILED');
    });
  });

  describe('session:start', () => {
    it('sets IN_PROGRESS and the deadline, emits thinking true and false around the first agent message, and a second start fails', async () => {
      const user = await registerUser(app);
      const sessionId = await createdSession(user);
      const socket = await connect(user);
      await send(socket, 'session:join', { sessionId });
      const order: string[] = [];
      socket.on('agent:thinking', (payload: { active: boolean }) => order.push(`thinking ${payload.active}`));
      socket.on('message:new', (payload: MessageEvent) => order.push(`message ${payload.role}`));
      const thinkingOff = next<{ active: boolean }>(socket, 'agent:thinking', (payload) => !payload.active);
      llm.reply(interviewerReply('Od czego zaczniesz projekt?'));

      const ack = await send<StateData>(socket, 'session:start');
      await thinkingOff;

      const now = clock.now();
      expect(ack.ok).toBe(true);
      expect(ack.data?.status).toBe('IN_PROGRESS');
      expect(ack.data?.startedAt).toBe(new Date(now).toISOString());
      expect(ack.data?.deadlineAt).toBe(new Date(now + 900_000).toISOString());
      expect(ack.data?.phases[0]).toMatchObject({
        status: 'ACTIVE',
        startedAt: new Date(now).toISOString(),
        endsAt: new Date(now + 900_000).toISOString(),
      });
      expect(order).toEqual(['thinking true', 'message AGENT', 'thinking false']);
      const stored = await prisma.session.findUniqueOrThrow({ where: { id: sessionId } });
      expect(stored.status).toBe('IN_PROGRESS');
      expect(stored.deadlineAt?.getTime()).toBe(now + 900_000);
      const messages = await prisma.message.findMany({ where: { sessionPhase: { sessionId } } });
      expect(messages.map((message) => [message.role, message.text])).toEqual([['AGENT', 'Od czego zaczniesz projekt?']]);

      const second = await send(socket, 'session:start');

      expect(second.error?.code).toBe('INVALID_STATE');
    });

    it('gives INVALID_STATE before session:join', async () => {
      const socket = await connect(await registerUser(app));

      const ack = await send(socket, 'session:start');

      expect(ack.error?.code).toBe('INVALID_STATE');
    });
  });

  describe('message:send', () => {
    it('stores the message, emits it, and makes one interviewer call with the context, answered by one agent message', async () => {
      const { socket, sessionId } = await startedSession();
      const callsBefore = llm.requests.length;
      const userEcho = next<MessageEvent>(socket, 'message:new', (message) => message.role === 'USER');
      const answer = next<MessageEvent>(socket, 'message:new', agentMessage);
      llm.reply(interviewerReply('Dlaczego PostgreSQL?'));

      const ack = await send<MessageEvent>(socket, 'message:send', { text: 'Użyję bazy PostgreSQL.' });

      expect(ack.ok).toBe(true);
      expect(ack.data).toMatchObject({ role: 'USER', source: 'TEXT', text: 'Użyję bazy PostgreSQL.' });
      expect(await userEcho).toEqual(ack.data);
      expect((await answer).text).toBe('Dlaczego PostgreSQL?');
      expect(llm.requests.length - callsBefore).toBe(1);
      const context = llm.requests.at(-1)?.messages.map((message) => message.content).join('\n') ?? '';
      const session = await prisma.session.findUniqueOrThrow({ where: { id: sessionId }, include: { task: true } });
      expect(context).toContain(session.task.text);
      expect(context).toContain(session.task.expectedTopics[0]);
      expect(context).toContain('Projekt systemu');
      expect(context).toContain('Level: MID');
      expect(context).toContain('Speak Polish');
      expect(context).toContain('User: Użyję bazy PostgreSQL.');
      expect(context).toContain('Hint for this turn:');
      const messages = await prisma.message.findMany({ where: { sessionPhase: { sessionId } }, orderBy: { seq: 'asc' } });
      expect(messages.map((message) => message.role)).toEqual(['AGENT', 'USER', 'AGENT']);
      expect(messages[2]?.text).toBe('Dlaczego PostgreSQL?');
    });

    it('returns the conversation in the state after a new join', async () => {
      const { socket, sessionId } = await startedSession();
      const answer = next<MessageEvent>(socket, 'message:new', agentMessage);
      await send(socket, 'message:send', { text: 'Cache przed bazą.' });
      await answer;

      const ack = await send<StateData>(socket, 'session:join', { sessionId });

      expect(ack.data?.messages.map((message) => message.role)).toEqual(['AGENT', 'USER', 'AGENT']);
      expect(ack.data?.messages[1]?.text).toBe('Cache przed bazą.');
    });

    it('shows only the answer to the newer message when it arrives during a slow call', async () => {
      const { socket, sessionId } = await startedSession();
      const slow = deferred<string>();
      llm.reply(slow.promise, interviewerReply('Answer to the second message'));
      const shown: string[] = [];
      socket.on('message:new', (message: MessageEvent) => {
        if (message.role === 'AGENT') shown.push(message.text);
      });
      const thinking = next<{ active: boolean }>(socket, 'agent:thinking', (payload) => payload.active);
      await send(socket, 'message:send', { text: 'First' });
      await thinking;
      const answer = next<MessageEvent>(socket, 'message:new', agentMessage);
      const thinkingOff = next<{ active: boolean }>(socket, 'agent:thinking', (payload) => !payload.active);

      await send(socket, 'message:send', { text: 'Second' });
      slow.resolve(interviewerReply('Answer to the first message'));

      expect((await answer).text).toBe('Answer to the second message');
      await thinkingOff;
      expect(shown).toEqual(['Answer to the second message']);
      const texts = (await prisma.message.findMany({ where: { sessionPhase: { sessionId } } })).map((m) => m.text);
      expect(texts).not.toContain('Answer to the first message');
    });

    it('sends the fallback sentence after two invalid answers, and the session continues', async () => {
      const { socket } = await startedSession();
      llm.reply('not json', '{"say": 1}');
      const fallback = next<MessageEvent>(socket, 'message:new', agentMessage);

      await send(socket, 'message:send', { text: 'Hello?' });

      expect((await fallback).text).toBe(FALLBACK_SENTENCES.PL);
      llm.reply(interviewerReply('Back to the task'));
      const nextAnswer = next<MessageEvent>(socket, 'message:new', agentMessage);
      await send(socket, 'message:send', { text: 'OK' });
      expect((await nextAnswer).text).toBe('Back to the task');
    });

    it.each([
      ['an empty text', { text: '' }],
      ['a text of 2001 characters', { text: 'x'.repeat(2001) }],
      ['only spaces', { text: '   ' }],
      ['an unknown field', { text: 'Hi', role: 'AGENT' }],
    ])('gives VALIDATION_FAILED for %s', async (_name, payload) => {
      const { socket } = await startedSession();

      const ack = await send(socket, 'message:send', payload);

      expect(ack.error?.code).toBe('VALIDATION_FAILED');
    });

    it('accepts a text of 2000 characters', async () => {
      const { socket } = await startedSession();
      const answer = next<MessageEvent>(socket, 'message:new', agentMessage);

      const ack = await send(socket, 'message:send', { text: 'x'.repeat(2000) });

      expect(ack.ok).toBe(true);
      await answer;
    });

    it('gives INVALID_STATE before session:start', async () => {
      const user = await registerUser(app);
      const sessionId = await createdSession(user);
      const socket = await connect(user);
      await send(socket, 'session:join', { sessionId });

      const ack = await send(socket, 'message:send', { text: 'Hi' });

      expect(ack.error?.code).toBe('INVALID_STATE');
    });
  });
});
