import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { DEFINITION_VERSION } from '../src/catalog/definitions';
import { seedTasks } from '../src/catalog/seed-tasks';
import { SessionStatus } from '../src/generated/prisma/client';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp } from './test-app';
import { registerUser, TestUser } from './users';

/** GET /api/sessions, used by the active session banner (spec 003/R5, spec 008/R1). */
describe('GET /api/sessions (real PostgreSQL)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    await seedTasks(prisma);
  });

  afterAll(async () => {
    await app.close();
  });

  async function addSession(user: TestUser, status: SessionStatus, createdAt: string) {
    const task = await prisma.task.findFirstOrThrow({ where: { archived: false, modes: { has: 'SYSTEM_DESIGN' } } });
    return prisma.session.create({
      data: {
        userId: user.id,
        taskId: task.id,
        mode: 'SYSTEM_DESIGN',
        level: task.level,
        language: 'PL',
        liveNotes: true,
        definitionVersion: DEFINITION_VERSION,
        status,
        createdAt: new Date(createdAt),
      },
      include: { task: true },
    });
  }

  function list(user: TestUser, query = ''): request.Test {
    return request(app.getHttpServer()).get(`/api/sessions${query}`).set('Cookie', user.cookie);
  }

  it('returns the own sessions with the given statuses, newest first, with the task title', async () => {
    const user = await registerUser(app);
    const other = await registerUser(app);
    await addSession(user, 'COMPLETED', '2026-11-20T10:00:00Z');
    const active = await addSession(user, 'IN_PROGRESS', '2026-11-22T10:00:00Z');
    const ended = await addSession(user, 'ABANDONED', '2026-11-21T10:00:00Z');
    await addSession(other, 'IN_PROGRESS', '2026-11-23T10:00:00Z');

    const response = await list(user, '?status=IN_PROGRESS,ABANDONED').expect(200);

    expect(response.body).toEqual({
      items: [
        {
          id: active.id,
          status: 'IN_PROGRESS',
          mode: 'SYSTEM_DESIGN',
          level: active.level,
          language: 'PL',
          createdAt: '2026-11-22T10:00:00.000Z',
          task: { id: active.task.id, number: active.task.number, title: active.task.title },
          overallScore: null,
        },
        expect.objectContaining({ id: ended.id, status: 'ABANDONED' }) as unknown,
      ],
      total: 2,
      page: 1,
      limit: 20,
    });
  });

  it('gives the overall score of a COMPLETED session and null for one without a result', async () => {
    const user = await registerUser(app);
    const completed = await addSession(user, 'COMPLETED', '2026-11-20T10:00:00Z');
    await prisma.evaluation.create({
      data: { sessionId: completed.id, overallScore: 66, strengths: ['a', 'b', 'c'], improvements: ['d', 'e', 'f'], createdAt: new Date() },
    });
    const failed = await addSession(user, 'EVALUATION_FAILED', '2026-11-21T10:00:00Z');

    const response = await list(user).expect(200);

    expect((response.body as { items: { id: string; overallScore: number | null }[] }).items).toEqual([
      expect.objectContaining({ id: failed.id, overallScore: null }),
      expect.objectContaining({ id: completed.id, overallScore: 66 }),
    ]);
  });

  it('returns all own sessions without a filter', async () => {
    const user = await registerUser(app);
    await addSession(user, 'COMPLETED', '2026-11-20T10:00:00Z');
    await addSession(user, 'CREATED', '2026-11-21T10:00:00Z');

    const response = await list(user).expect(200);

    expect(response.body).toMatchObject({ total: 2 });
  });

  it('pages the own sessions, newest first, with the total of all pages (008/A1)', async () => {
    const user = await registerUser(app);
    const oldest = await addSession(user, 'COMPLETED', '2026-11-20T10:00:00Z');
    const middle = await addSession(user, 'ABANDONED', '2026-11-21T10:00:00Z');
    const newest = await addSession(user, 'EVALUATION_FAILED', '2026-11-22T10:00:00Z');

    const first = await list(user, '?page=1&limit=2').expect(200);
    const second = await list(user, '?page=2&limit=2').expect(200);

    const ids = (body: unknown) => (body as { items: { id: string }[] }).items.map(({ id }) => id);
    expect(first.body).toMatchObject({ total: 3, page: 1, limit: 2 });
    expect(ids(first.body)).toEqual([newest.id, middle.id]);
    expect(second.body).toMatchObject({ total: 3, page: 2, limit: 2 });
    expect(ids(second.body)).toEqual([oldest.id]);
  });

  it('returns 400 for an unknown status', async () => {
    const user = await registerUser(app);

    const response = await list(user, '?status=CREATED,FINISHED').expect(400);

    expect(response.body).toMatchObject({ details: [{ field: 'status' }] });
  });

  it('returns 400, not 500, for a page number above 10000', async () => {
    const user = await registerUser(app);

    const response = await list(user, '?page=1000000000000000000&limit=100').expect(400);

    expect(response.body).toMatchObject({ details: [{ field: 'page', message: 'must be at most 10000' }] });
  });

  it('returns 401 without login', async () => {
    await request(app.getHttpServer()).get('/api/sessions').expect(401);
  });
});
