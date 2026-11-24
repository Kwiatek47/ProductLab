import { INestApplication } from '@nestjs/common';
import { Redis } from 'ioredis';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { App } from 'supertest/types';
import { adminTasksCacheKey, availableTasksCacheKey, modesCacheKey } from '../src/cache/cache-keys';
import { DEFINITION_VERSION } from '../src/catalog/definitions';
import { EvaluationService } from '../src/evaluation/evaluation.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { REDIS } from '../src/redis/redis.module';
import { createTestApp } from './test-app';
import { registerUser, TestUser } from './users';

/**
 * Every task title of this suite holds this token, so `afterAll` deletes them
 * again. Other suites read the first 100 active tasks.
 */
const suiteToken = `t21-${randomUUID().slice(0, 8)}`;

/** Test tasks use the level SENIOR: other suites draw JUNIOR and MID tasks with exact expectations. */
const validTask = {
  text: 'Zaprojektuj system, który zbiera odczyty z liczników prądu co minutę.',
  modes: ['SYSTEM_DESIGN'],
  level: 'SENIOR',
  expectedTopics: ['ingestion', 'time series'],
  plannedRequirements: [
    'Liczba liczników rośnie 10 razy w ciągu roku.',
    'Odczyty z ostatniej godziny muszą być dostępne w 1 sekundę.',
    'Licznik może wysłać ten sam odczyt dwa razy.',
  ],
};

interface ListItem {
  id: string;
  title: string;
  status?: string;
  bestScore?: number | null;
  sessionCount?: number;
  averageScore?: number | null;
}

interface ListPage {
  items: ListItem[];
  total: number;
}

/** The catalog cache in Redis (spec 002/R9) with real PostgreSQL and Redis. */
describe('Catalog cache (real PostgreSQL and Redis)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let redis: Redis;
  let admin: TestUser;
  const ownUserIds: string[] = [];
  /** Spy on the task reads in PostgreSQL: a call that does not read tasks came from Redis. */
  let taskReads: jest.SpyInstance;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    redis = app.get(REDIS);
    admin = await register();
    await prisma.user.update({ where: { id: admin.id }, data: { role: 'ADMIN' } });
  });

  beforeEach(() => {
    taskReads = jest.spyOn(prisma.task, 'findMany');
  });

  afterEach(() => {
    taskReads.mockRestore();
  });

  /** Deletes this suite's sessions and tasks. A task with a session of another suite is archived instead. */
  afterAll(async () => {
    const ours = { title: { contains: suiteToken } };
    await prisma.session.deleteMany({ where: { userId: { in: ownUserIds }, task: ours } });
    await prisma.task.deleteMany({ where: { ...ours, sessions: { none: {} } } });
    await prisma.task.updateMany({ where: ours, data: { archived: true } });
    await app.close();
  });

  async function register(): Promise<TestUser> {
    const user = await registerUser(app);
    ownUserIds.push(user.id);
    return user;
  }

  function reads(): number {
    return taskReads.mock.calls.length;
  }

  function available(user: TestUser, query = ''): Promise<ListPage> {
    return request(app.getHttpServer())
      .get(`/api/tasks/available?limit=100${query}`)
      .set('Cookie', user.cookie)
      .expect(200)
      .then((response) => response.body as ListPage);
  }

  function adminList(query: string): Promise<ListPage> {
    return request(app.getHttpServer())
      .get(`/api/tasks?${query}`)
      .set('Cookie', admin.cookie)
      .expect(200)
      .then((response) => response.body as ListPage);
  }

  /** Creates an active task through the admin api and returns its id and title. */
  async function createTask(): Promise<{ id: string; title: string }> {
    const title = `Liczniki prądu ${suiteToken} ${randomUUID().slice(0, 8)}`;
    const response = await request(app.getHttpServer())
      .post('/api/tasks')
      .set('Cookie', admin.cookie)
      .send({ ...validTask, title })
      .expect(201);
    return { id: (response.body as { id: string }).id, title };
  }

  function updateTask(id: string, body: Record<string, unknown>): request.Test {
    return request(app.getHttpServer()).put(`/api/tasks/${id}`).set('Cookie', admin.cookie).send(body).expect(200);
  }

  function archiveTask(id: string): request.Test {
    return request(app.getHttpServer()).delete(`/api/tasks/${id}`).set('Cookie', admin.cookie).expect(204);
  }

  function itemOf(page: ListPage, taskId: string): ListItem | undefined {
    return page.items.find((item) => item.id === taskId);
  }

  async function startSession(user: TestUser, taskId: string): Promise<string> {
    const created = await request(app.getHttpServer())
      .post('/api/sessions')
      .set('Cookie', user.cookie)
      .send({ mode: 'SYSTEM_DESIGN', level: 'SENIOR', taskId })
      .expect(201);
    return (created.body as { id: string }).id;
  }

  /** A session on the task, ended and waiting for its evaluation (spec 007). */
  async function evaluatingSession(user: TestUser, taskId: string): Promise<string> {
    const sessionId = await startSession(user, taskId);
    const startedAt = new Date(Date.now() - 10 * 60_000);
    const endedAt = new Date();
    const phase = await prisma.sessionPhase.update({
      where: { sessionId_order: { sessionId, order: 0 } },
      data: { status: 'DONE', startedAt, endedAt },
    });
    await prisma.message.create({ data: { sessionPhaseId: phase.id, role: 'USER', text: 'Kolejka i baza.', createdAt: startedAt } });
    await prisma.session.update({ where: { id: sessionId }, data: { status: 'EVALUATING', startedAt, endedAt } });
    return sessionId;
  }

  describe('GET /api/tasks/available', () => {
    it('serves a second call within 10 minutes from Redis, also with other filters and pages (002/A9)', async () => {
      const user = await register();
      const task = await createTask();
      expect(itemOf(await available(user), task.id)).toMatchObject({ status: 'NEW' });
      const before = reads();

      const second = await available(user);
      const filtered = await available(user, '&level=SENIOR&mode=SYSTEM_DESIGN&status=NEW&page=1');

      expect(reads()).toBe(before);
      expect(itemOf(second, task.id)).toMatchObject({ title: task.title, status: 'NEW' });
      expect(itemOf(filtered, task.id)).toBeDefined();
      expect(filtered.items.every((item) => item.status === 'NEW')).toBe(true);
      const ttl = await redis.ttl(availableTasksCacheKey(user.id));
      expect(ttl).toBeGreaterThan(0);
      expect(ttl).toBeLessThanOrEqual(600);
    });

    it('reads PostgreSQL again after a task edit (002/A9)', async () => {
      const user = await register();
      const task = await createTask();
      await available(user);

      await updateTask(task.id, { title: `${task.title} v2` });
      const before = reads();
      const page = await available(user);

      expect(reads()).toBe(before + 1);
      expect(itemOf(page, task.id)?.title).toBe(`${task.title} v2`);
    });

    it('reads PostgreSQL again after a new result of that user, and keeps the entry of another user (002/A9)', async () => {
      const user = await register();
      const other = await register();
      const task = await createTask();
      const sessionId = await evaluatingSession(user, task.id);
      expect(itemOf(await available(user), task.id)).toMatchObject({ status: 'TRIED', bestScore: null });
      await available(other);

      // The fake LLM gives 4 on every criterion: overall score 75.
      await app.get(EvaluationService).evaluate(sessionId);
      const before = reads();
      const page = await available(user);
      const afterUser = reads();
      await available(other);

      expect(afterUser).toBe(before + 1);
      expect(itemOf(page, task.id)).toMatchObject({ status: 'SOLVED', bestScore: 75 });
      expect(reads()).toBe(afterUser);
    });

    it('reads PostgreSQL again after a task create, archive and restore', async () => {
      const user = await register();
      await available(user);

      const task = await createTask();
      expect(itemOf(await available(user), task.id)).toBeDefined();
      await archiveTask(task.id);
      expect(itemOf(await available(user), task.id)).toBeUndefined();
      await updateTask(task.id, { archived: false });
      expect(itemOf(await available(user), task.id)).toBeDefined();
    });

    it('reads PostgreSQL again after the user starts a session and after the user deletes it', async () => {
      const user = await register();
      const task = await createTask();
      await available(user);

      const sessionId = await startSession(user, task.id);
      expect(itemOf(await available(user), task.id)?.status).toBe('TRIED');
      await request(app.getHttpServer()).delete(`/api/sessions/${sessionId}`).set('Cookie', user.cookie).expect(204);
      expect(itemOf(await available(user), task.id)?.status).toBe('NEW');
    });

    it('reads PostgreSQL again after the api starts, because the seed may have changed the tasks', async () => {
      const user = await register();
      await available(user);
      // A task the seed would add before the start: the running app does not know about it.
      const seeded = await prisma.task.create({ data: { ...validTask, level: 'SENIOR', title: `Seed ${suiteToken}` } });

      const restarted = await createTestApp();
      try {
        const response = await request(restarted.getHttpServer())
          .get('/api/tasks/available?limit=100')
          .set('Cookie', user.cookie)
          .expect(200);
        expect(itemOf(response.body as ListPage, seeded.id)).toBeDefined();
      } finally {
        await restarted.close();
      }
    });
  });

  describe('GET /api/tasks (admin)', () => {
    it('serves a second call within 10 minutes from Redis, with one entry per query', async () => {
      const task = await createTask();
      const filters = `search=${encodeURIComponent(task.title)}&archived=false&level=SENIOR&mode=SYSTEM_DESIGN`;
      const query = `${filters}&page=1&limit=5`;
      expect((await adminList(query)).items.map((item) => item.id)).toEqual([task.id]);
      const before = reads();

      expect((await adminList(query)).items.map((item) => item.id)).toEqual([task.id]);
      expect(reads()).toBe(before);
      expect((await adminList(`${filters}&page=2&limit=5`)).items).toEqual([]);
      expect(reads()).toBe(before + 1);
      const key = adminTasksCacheKey({ search: task.title, archived: 'false', level: 'SENIOR', mode: 'SYSTEM_DESIGN', page: 1, limit: 5 });
      const ttl = await redis.ttl(key);
      expect(ttl).toBeGreaterThan(0);
      expect(ttl).toBeLessThanOrEqual(600);
    });

    it('reads PostgreSQL again after a task create, edit, archive and restore', async () => {
      const query = `search=${suiteToken}&archived=false&limit=100`;
      await adminList(query);

      const task = await createTask();
      expect(itemOf(await adminList(query), task.id)).toBeDefined();
      await updateTask(task.id, { title: `${task.title} v2` });
      expect(itemOf(await adminList(query), task.id)?.title).toBe(`${task.title} v2`);
      await archiveTask(task.id);
      expect(itemOf(await adminList(query), task.id)).toBeUndefined();
      await updateTask(task.id, { archived: false });
      expect(itemOf(await adminList(query), task.id)).toBeDefined();
    });

    it('reads PostgreSQL again after a new session and a new result on a task', async () => {
      const user = await register();
      const task = await createTask();
      const query = `search=${encodeURIComponent(task.title)}`;
      expect(itemOf(await adminList(query), task.id)).toMatchObject({ sessionCount: 0, averageScore: null });

      const sessionId = await evaluatingSession(user, task.id);
      expect(itemOf(await adminList(query), task.id)).toMatchObject({ sessionCount: 1, averageScore: null });
      await app.get(EvaluationService).evaluate(sessionId);
      expect(itemOf(await adminList(query), task.id)).toMatchObject({ sessionCount: 1, averageScore: 75 });
    });

    it('reads PostgreSQL again after a user with sessions on a task deletes the account', async () => {
      const user = await register();
      const task = await createTask();
      const query = `search=${encodeURIComponent(task.title)}`;
      await startSession(user, task.id);
      expect(itemOf(await adminList(query), task.id)).toMatchObject({ sessionCount: 1 });

      await request(app.getHttpServer()).delete('/api/users/me').set('Cookie', user.cookie).expect(204);

      expect(itemOf(await adminList(query), task.id)).toMatchObject({ sessionCount: 0 });
    });
  });

  describe('GET /api/progress', () => {
    it('reads PostgreSQL again after a task create, archive and restore (activeTasks)', async () => {
      const user = await register();
      const progress = async () =>
        ((await request(app.getHttpServer()).get('/api/progress').set('Cookie', user.cookie).expect(200)).body as { activeTasks: number })
          .activeTasks;
      const active = await progress();

      const task = await createTask();
      expect(await progress()).toBe(active + 1);
      await archiveTask(task.id);
      expect(await progress()).toBe(active);
      await updateTask(task.id, { archived: false });
      expect(await progress()).toBe(active + 1);
    });
  });

  describe('GET /api/modes', () => {
    const key = modesCacheKey(DEFINITION_VERSION);

    afterEach(async () => {
      await redis.del(key);
    });

    it('serves the modes from Redis for at most 10 minutes', async () => {
      await redis.del(key);
      const first = await request(app.getHttpServer()).get('/api/modes').expect(200);
      const ttl = await redis.ttl(key);
      expect(ttl).toBeGreaterThan(0);
      expect(ttl).toBeLessThanOrEqual(600);
      // A value changed only in Redis proves that the second call reads Redis.
      await redis.set(key, JSON.stringify({ ...(first.body as object), levels: ['JUNIOR'] }), 'KEEPTTL');

      const second = await request(app.getHttpServer()).get('/api/modes').expect(200);

      expect(second.body).toEqual({ ...(first.body as object), levels: ['JUNIOR'] });
    });
  });
});
