import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { io, Socket } from 'socket.io-client';
import request from 'supertest';
import { App } from 'supertest/types';
import { seedTasks } from '../src/catalog/seed-tasks';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, uniqueClientIp } from './test-app';
import { registerUser, TEST_PASSWORD, TestUser } from './users';

interface Ack<T = unknown> {
  ok: boolean;
  data?: T;
  error?: { code: string; message: string };
}

interface MessageView {
  role: 'USER' | 'AGENT';
  text: string;
}

/**
 * Evidence that user input is stored as plain data: SQL injection attempts do
 * not reach the database as SQL (Prisma sends parameters), and HTML or script
 * text comes back unchanged, so the browser must show it as text.
 */
describe('Security: SQL injection and XSS input (real PostgreSQL and Redis, fake LLM)', () => {
  let app: INestApplication<App>;
  let url: string;
  let prisma: PrismaService;
  const sockets: Socket[] = [];

  const XSS_NAME = '<img src=x onerror=alert(1)>';
  const SQL_AND_SCRIPT_MESSAGE = `'; DROP TABLE "User"; -- <script>alert(1)</script>`;

  beforeAll(async () => {
    app = await createTestApp();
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

  it('stores a display name with HTML as plain text and returns it unchanged', async () => {
    const email = `user-${randomUUID()}@example.com`;

    const registered = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ email, password: TEST_PASSWORD, displayName: XSS_NAME })
      .expect(201);

    expect((registered.body as { displayName: string }).displayName).toBe(XSS_NAME);
    const cookie = ((registered.headers['set-cookie'] as unknown as string[])[0] ?? '').split(';')[0] ?? '';
    const me = await request(app.getHttpServer()).get('/api/auth/me').set('Cookie', cookie).expect(200);
    expect((me.body as { displayName: string }).displayName).toBe(XSS_NAME);
    const stored = await prisma.user.findUniqueOrThrow({ where: { email } });
    expect(stored.displayName).toBe(XSS_NAME);
  });

  it.each([`x' OR '1'='1@example.com`, `x'--@example.com`])(
    'refuses a login with the SQL injection email %s without a server error',
    async (email) => {
      const usersBefore = await prisma.user.count();

      const response = await request(app.getHttpServer())
        .post('/api/auth/login')
        .set('X-Forwarded-For', uniqueClientIp())
        .send({ email, password: `' OR '1'='1` });

      expect([400, 401]).toContain(response.status);
      expect(response.headers['set-cookie']).toBeUndefined();
      expect(await prisma.user.count()).toBe(usersBefore);
    },
  );

  it('stores a session message with SQL and a script tag unchanged, and the User table still works', async () => {
    const user = await registerUser(app);
    const created = await request(app.getHttpServer())
      .post('/api/sessions')
      .set('Cookie', user.cookie)
      .send({ mode: 'SYSTEM_DESIGN', level: 'MID' })
      .expect(201);
    const sessionId = (created.body as { id: string }).id;
    const socket = await connect(user);
    await socket.emitWithAck('session:join', { sessionId });
    await socket.emitWithAck('session:start');

    const ack = (await socket.emitWithAck('message:send', { text: SQL_AND_SCRIPT_MESSAGE })) as Ack<MessageView>;

    expect(ack.ok).toBe(true);
    expect(ack.data?.text).toBe(SQL_AND_SCRIPT_MESSAGE);
    const state = (await socket.emitWithAck('session:join', { sessionId })) as Ack<{ messages: MessageView[] }>;
    expect(state.data?.messages.filter((message) => message.role === 'USER').map((message) => message.text)).toEqual([
      SQL_AND_SCRIPT_MESSAGE,
    ]);
    const stored = await prisma.message.findFirstOrThrow({ where: { sessionPhase: { sessionId }, role: 'USER' } });
    expect(stored.text).toBe(SQL_AND_SCRIPT_MESSAGE);
    expect(await prisma.user.findUnique({ where: { id: user.id } })).not.toBeNull();
    await request(app.getHttpServer()).get('/api/auth/me').set('Cookie', user.cookie).expect(200);
  });
});
