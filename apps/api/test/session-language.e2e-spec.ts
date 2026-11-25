import { INestApplication } from '@nestjs/common';
import { io, Socket } from 'socket.io-client';
import request from 'supertest';
import { App } from 'supertest/types';
import { seedTasks } from '../src/catalog/seed-tasks';
import { FALLBACK_SENTENCES } from '../src/harness/interviewer';
import { FakeLlmClient, interviewerReply } from '../src/llm/fake-llm.client';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, FakeClock } from './test-app';
import { registerUser, TestUser } from './users';

interface Ack<T = unknown> {
  ok: boolean;
  data?: T;
}

interface MessageEvent {
  role: 'USER' | 'AGENT';
  text: string;
}

/**
 * The language and live notes chosen in the session form reach the
 * interviewer (spec 003/R1, 005/R8, 005/R9, 005/R12; ticket T20).
 */
describe('Session language and live notes (real PostgreSQL and Redis, fake LLM)', () => {
  let app: INestApplication<App>;
  let url: string;
  /** A turn whose last user message is BREAK gets broken answers, so it ends with the fallback sentence. */
  const BREAK = 'BREAK';
  const llm = new FakeLlmClient((request, callNumber) => {
    const context = request.messages[request.messages.length - 1]?.content ?? '';
    return context.includes(`User: ${BREAK}\n\nHint for this turn:`) ? 'not json' : interviewerReply(`Fake question ${callNumber}`);
  });
  const sockets: Socket[] = [];

  beforeAll(async () => {
    app = await createTestApp(new FakeClock(), { llm });
    await app.listen(0, '127.0.0.1');
    url = await app.getUrl();
    await seedTasks(app.get(PrismaService));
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

  function nextAgentMessage(socket: Socket): Promise<MessageEvent> {
    return new Promise((resolve) => {
      const listener = (message: MessageEvent) => {
        if (message.role !== 'AGENT') return;
        socket.off('message:new', listener);
        resolve(message);
      };
      socket.on('message:new', listener);
    });
  }

  /** Creates a session with the form values, joins it and starts it. */
  async function startedSession(body: { language: 'PL' | 'EN'; liveNotes: boolean }) {
    const user = await registerUser(app);
    const created = await request(app.getHttpServer())
      .post('/api/sessions')
      .set('Cookie', user.cookie)
      .send({ mode: 'SYSTEM_DESIGN', level: 'MID', ...body })
      .expect(201);
    const sessionId = (created.body as { id: string }).id;
    const socket = await connect(user);
    const joined = (await socket.emitWithAck('session:join', { sessionId })) as Ack<{
      language: string;
      liveNotes: boolean;
    }>;
    const requestsBefore = llm.requests.length;
    const firstQuestion = nextAgentMessage(socket);
    await socket.emitWithAck('session:start');
    await firstQuestion;
    const firstRequest = llm.requests[requestsBefore];
    return { socket, joined, system: firstRequest?.messages[0]?.content ?? '', firstRequest };
  }

  it('gives an English session English prompts, no notes when they are off, and the English fallback sentence', async () => {
    const { socket, joined, system, firstRequest } = await startedSession({ language: 'EN', liveNotes: false });

    expect(joined.data).toMatchObject({ language: 'EN', liveNotes: false });
    expect(firstRequest?.language).toBe('EN');
    expect(system).toContain('Speak English.');
    expect(system).toContain('Write "say" and the live notes only in English');
    expect(system).toContain('Return an empty notes list');

    const fallback = nextAgentMessage(socket);
    await socket.emitWithAck('message:send', { text: BREAK });
    expect((await fallback).text).toBe(FALLBACK_SENTENCES.EN);
  });

  it('gives a Polish session Polish prompts, notes when they are on, and the Polish fallback sentence', async () => {
    const { socket, joined, system, firstRequest } = await startedSession({ language: 'PL', liveNotes: true });

    expect(joined.data).toMatchObject({ language: 'PL', liveNotes: true });
    expect(firstRequest?.language).toBe('PL');
    expect(system).toContain('Speak Polish.');
    expect(system).not.toContain('Return an empty notes list');

    const fallback = nextAgentMessage(socket);
    await socket.emitWithAck('message:send', { text: BREAK });
    expect((await fallback).text).toBe(FALLBACK_SENTENCES.PL);
  });
});
