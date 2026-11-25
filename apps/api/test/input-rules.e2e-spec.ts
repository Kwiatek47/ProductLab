import { INestApplication } from '@nestjs/common';
import { io, Socket } from 'socket.io-client';
import request from 'supertest';
import { App } from 'supertest/types';
import { seedTasks } from '../src/catalog/seed-tasks';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, FakeClock } from './test-app';
import { registerUser, TestUser } from './users';

interface Ack {
  ok: boolean;
  error?: { code: string; message: string };
}

interface ErrorBody {
  statusCode: number;
  details?: { field: string; message: string }[];
}

/**
 * Every input is validated and unknown fields are rejected
 * (architecture.md, "Fixed rules"), also on endpoints and events that take no input.
 */
describe('Input rules of endpoints and events without input (real PostgreSQL and Redis, fake LLM)', () => {
  let app: INestApplication<App>;
  let url: string;
  let prisma: PrismaService;
  const sockets: Socket[] = [];

  beforeAll(async () => {
    app = await createTestApp(new FakeClock());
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

  async function createdSession(user: TestUser): Promise<string> {
    const response = await request(app.getHttpServer())
      .post('/api/sessions')
      .set('Cookie', user.cookie)
      .send({ mode: 'SYSTEM_DESIGN', level: 'MID' })
      .expect(201);
    return (response.body as { id: string }).id;
  }

  async function joined(user: TestUser, sessionId: string): Promise<Socket> {
    const socket = io(url, { transports: ['websocket'], reconnection: false, extraHeaders: { Cookie: user.cookie } });
    sockets.push(socket);
    await new Promise<void>((resolve, reject) => {
      socket.once('connect', () => resolve());
      socket.once('connect_error', reject);
    });
    await socket.emitWithAck('session:join', { sessionId });
    return socket;
  }

  describe('REST', () => {
    it('B2: logout with an unknown body field gives 400 with one details entry', async () => {
      const user = await registerUser(app);

      const response = await request(app.getHttpServer())
        .post('/api/auth/logout')
        .set('Cookie', user.cookie)
        .send({ x: 1 })
        .expect(400);

      expect((response.body as ErrorBody).details).toEqual([{ field: 'x', message: 'is not allowed' }]);
    });

    it('B2: evaluation retry with an unknown body field gives 400', async () => {
      const user = await registerUser(app);
      const sessionId = await createdSession(user);

      const response = await request(app.getHttpServer())
        .post(`/api/sessions/${sessionId}/evaluation`)
        .set('Cookie', user.cookie)
        .send({ x: 1 })
        .expect(400);

      expect((response.body as ErrorBody).details).toEqual([{ field: 'x', message: 'is not allowed' }]);
    });

    it.each(['/api/progress', '/api/auth/me', 'session', 'evaluation'])(
      'B2: GET %s with an unknown query parameter gives 400 with one details entry',
      async (target) => {
        const user = await registerUser(app);
        const path =
          target === 'session'
            ? `/api/sessions/${await createdSession(user)}`
            : target === 'evaluation'
              ? `/api/sessions/${await createdSession(user)}/evaluation`
              : target;

        const response = await request(app.getHttpServer()).get(`${path}?x=1`).set('Cookie', user.cookie).expect(400);

        expect(response.body).toMatchObject({ statusCode: 400, error: 'Bad Request' });
        expect((response.body as ErrorBody).details).toEqual([{ field: 'x', message: 'is not allowed' }]);
      },
    );

    it('still answers logout without a body and GET without a query', async () => {
      const user = await registerUser(app);

      await request(app.getHttpServer()).get('/api/progress').set('Cookie', user.cookie).expect(200);
      await request(app.getHttpServer()).post('/api/auth/logout').set('Cookie', user.cookie).expect(204);
    });

    it.each(['/api/modes', '/api/health'])('GET %s with an unknown query parameter gives 400, without one 200', async (path) => {
      const response = await request(app.getHttpServer()).get(`${path}?x=1`).expect(400);
      await request(app.getHttpServer()).get(path).expect(200);

      expect((response.body as ErrorBody).details).toEqual([{ field: 'x', message: 'is not allowed' }]);
    });

    it.each([
      ['a body field', '', { x: 1 }],
      ['a query parameter', '?x=1', undefined],
    ])('DELETE /api/users/me with %s gives 400 and keeps the account', async (_name, query, body) => {
      const user = await registerUser(app);

      const response = await request(app.getHttpServer())
        .delete(`/api/users/me${query}`)
        .set('Cookie', user.cookie)
        .send(body)
        .expect(400);

      expect((response.body as ErrorBody).details).toEqual([{ field: 'x', message: 'is not allowed' }]);
      expect(await prisma.user.findUnique({ where: { id: user.id } })).not.toBeNull();
    });

    it.each([
      ['a body field', '', { x: 1 }],
      ['a query parameter', '?x=1', undefined],
    ])('DELETE /api/tasks/:id with %s gives 400', async (_name, query, body) => {
      const admin = await registerUser(app);
      await prisma.user.update({ where: { id: admin.id }, data: { role: 'ADMIN' } });

      // An unknown id: without the rule the answer is 404, so no seeded task is ever archived here.
      const response = await request(app.getHttpServer())
        .delete(`/api/tasks/00000000-0000-4000-8000-000000000000${query}`)
        .set('Cookie', admin.cookie)
        .send(body)
        .expect(400);

      expect((response.body as ErrorBody).details).toEqual([{ field: 'x', message: 'is not allowed' }]);
    });

    it('B4: GET /api/tasks?page=10001 gives 400, page=10000 is allowed', async () => {
      const admin = await registerUser(app);
      await prisma.user.update({ where: { id: admin.id }, data: { role: 'ADMIN' } });
      const { cookie } = admin;

      const response = await request(app.getHttpServer()).get('/api/tasks?page=10001').set('Cookie', cookie).expect(400);
      await request(app.getHttpServer()).get('/api/tasks?page=10000').set('Cookie', cookie).expect(200);

      expect((response.body as ErrorBody).details).toEqual([{ field: 'page', message: 'must be a whole number from 1 to 10000' }]);
    });
  });

  describe('WebSocket', () => {
    it('B1: session:start with { x: 1 } gives VALIDATION_FAILED and the session stays CREATED', async () => {
      const user = await registerUser(app);
      const sessionId = await createdSession(user);
      const socket = await joined(user, sessionId);

      const ack = (await socket.emitWithAck('session:start', { x: 1 })) as Ack;

      expect(ack.error?.code).toBe('VALIDATION_FAILED');
      const stored = await prisma.session.findUniqueOrThrow({ where: { id: sessionId } });
      expect(stored.status).toBe('CREATED');
    });

    it('B3: voice:recording before session:start gives INVALID_STATE', async () => {
      const user = await registerUser(app);
      const socket = await joined(user, await createdSession(user));

      const ack = (await socket.emitWithAck('voice:recording', { active: true })) as Ack;

      expect(ack.error?.code).toBe('INVALID_STATE');
    });
  });
});
