import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { App } from 'supertest/types';
import { DEFINITION_VERSION } from '../src/catalog/definitions';
import { seedTasks } from '../src/catalog/seed-tasks';
import { PrismaService } from '../src/prisma/prisma.service';
import { anyNumber, anyString } from './matchers';
import { createTestApp } from './test-app';
import { registerUser, TestUser } from './users';

/**
 * Every task title of this suite holds this token, so `afterAll` deletes them
 * again. Other suites read the first 100 active tasks (available-tasks.e2e-spec.ts).
 */
const suiteToken = `t10-${randomUUID().slice(0, 8)}`;

/**
 * Test tasks use the level SENIOR. Other suites run at the same time and
 * draw JUNIOR tasks with exact expectations (sessions.e2e-spec.ts).
 */
const validTask = {
  title: `Kolejka zamówień w sklepie ${suiteToken}`,
  text: 'Zaprojektuj system, który przyjmuje zamówienia w sklepie internetowym w czasie wyprzedaży.',
  modes: ['SYSTEM_DESIGN'],
  level: 'SENIOR',
  expectedTopics: ['queue', 'idempotency'],
  plannedRequirements: [
    'Ruch rośnie 50 razy w pierwszej minucie wyprzedaży.',
    'Zamówienie nie może zostać przyjęte dwa razy.',
    'Magazyn potwierdza zamówienie z opóźnieniem do 10 minut.',
  ],
};

/** The sorted field names of the `details` of a 400 answer. */
function fields(body: unknown): string[] {
  return ((body as { details?: { field: string }[] }).details ?? []).map((detail) => detail.field).sort();
}

describe('Admin task catalog (real PostgreSQL and Redis)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let user: TestUser;
  let admin: TestUser;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    user = await registerUser(app);
    admin = await registerUser(app);
    await prisma.user.update({ where: { id: admin.id }, data: { role: 'ADMIN' } });
  });

  /** Users this suite registered. The cleanup deletes only their sessions, never another suite's. */
  const ownUserIds: string[] = [];

  /**
   * Deletes this suite's sessions and its tasks. A task that a parallel suite
   * has drawn keeps that session and is archived instead of deleted.
   */
  afterAll(async () => {
    const ours = { title: { contains: suiteToken } };
    await prisma.session.deleteMany({ where: { userId: { in: [user.id, admin.id, ...ownUserIds] }, task: ours } });
    await prisma.task.deleteMany({ where: { ...ours, sessions: { none: {} } } });
    await prisma.task.updateMany({ where: ours, data: { archived: true } });
    await app.close();
  });

  function createTask(body: Record<string, unknown>, cookie = admin.cookie): request.Test {
    return request(app.getHttpServer()).post('/api/tasks').set('Cookie', cookie).send(body);
  }

  function updateTask(id: string, body: Record<string, unknown>, cookie = admin.cookie): request.Test {
    return request(app.getHttpServer()).put(`/api/tasks/${id}`).set('Cookie', cookie).send(body);
  }

  /** Creates a valid task as the admin and returns its id. */
  async function createdTaskId(change: Record<string, unknown> = {}): Promise<string> {
    const response = await createTask({ ...validTask, ...change }).expect(201);
    return (response.body as { id: string }).id;
  }

  describe('POST /api/tasks', () => {
    it('creates a task with valid data (201) and returns it with the hidden notes', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/tasks')
        .set('Cookie', admin.cookie)
        .send(validTask)
        .expect(201);

      expect(response.body).toEqual({
        id: anyString,
        number: anyNumber,
        ...validTask,
        archived: false,
        createdAt: anyString,
        updatedAt: anyString,
        sessionCount: 0,
        averageScore: null,
      });
      const stored = await prisma.task.findUniqueOrThrow({ where: { id: (response.body as { id: string }).id } });
      expect(stored).toMatchObject({ ...validTask, archived: false });
    });

    it('returns 400 with one details entry per bad field', async () => {
      const before = await prisma.task.count();

      const response = await createTask({
        ...validTask,
        title: 'ab',
        text: 'za krótki',
        modes: ['BUSINESS_CASE'],
        level: 'GURU',
        expectedTopics: [],
        plannedRequirements: ['Ruch rośnie 50 razy.', 'za krótko'],
        priority: 1,
      }).expect(400);

      expect(response.body).toMatchObject({ statusCode: 400, message: 'Validation failed' });
      expect(fields(response.body)).toEqual([
        'expectedTopics',
        'level',
        'modes',
        'plannedRequirements',
        'priority',
        'text',
        'title',
      ]);
      expect(await prisma.task.count()).toBe(before);
    });

    it.each([
      ['no mode', { modes: [] }, 'modes'],
      ['a mode key not in code', { modes: ['BUSINESS_CASE'] }, 'modes'],
      ['2 planned requirements', { plannedRequirements: validTask.plannedRequirements.slice(0, 2) }, 'plannedRequirements'],
      [
        '5 planned requirements',
        { plannedRequirements: [...validTask.plannedRequirements, 'Czwarte wymaganie z testu.', 'Piąte wymaganie z testu.'] },
        'plannedRequirements',
      ],
      ['a planned requirement of 301 characters', { plannedRequirements: ['x'.repeat(301), ...validTask.plannedRequirements.slice(1)] }, 'plannedRequirements'],
      ['11 expected topics', { expectedTopics: Array.from({ length: 11 }, (_, index) => `topic ${index}`) }, 'expectedTopics'],
      ['a title of 121 characters', { title: 'x'.repeat(121) }, 'title'],
      ['a text of 2001 characters', { text: 'x'.repeat(2001) }, 'text'],
      ['a blank title', { title: '     ' }, 'title'],
      ['no level', { level: undefined }, 'level'],
    ])('returns 400 for %s', async (_case, change, field) => {
      const response = await createTask({ ...validTask, ...change }).expect(400);

      expect(fields(response.body)).toEqual([field]);
    });
  });

  describe('GET /api/tasks', () => {
    /**
     * Two tasks with a title token no other test uses: A (SENIOR, active), then B (MID, archived).
     * B is archived from the start, so a parallel suite never draws it for a session.
     */
    async function twoTasks(): Promise<{ token: string; a: string; b: string }> {
      const token = randomUUID().slice(0, 8);
      const a = await createdTaskId({ title: `Zadanie A ${token} ${suiteToken}` });
      const { id: b } = await prisma.task.create({
        data: { ...validTask, title: `Zadanie B ${token.toUpperCase()} ${suiteToken}`, level: 'MID', archived: true },
      });
      return { token, a, b };
    }

    function listTasks(query: string): request.Test {
      return request(app.getHttpServer()).get(`/api/tasks?${query}`).set('Cookie', admin.cookie);
    }

    function ids(body: unknown): string[] {
      return (body as { items: { id: string }[] }).items.map((item) => item.id);
    }

    it('returns active and archived tasks with hidden notes, usage and the page, ordered by number', async () => {
      const { token, a, b } = await twoTasks();

      const response = await listTasks(`search=${token}`).expect(200);

      expect(response.body).toMatchObject({ total: 2, page: 1, limit: 20 });
      expect(ids(response.body)).toEqual([a, b]);
      expect((response.body as { items: unknown[] }).items[1]).toEqual({
        id: b,
        number: anyNumber,
        ...validTask,
        title: `Zadanie B ${token.toUpperCase()} ${suiteToken}`,
        level: 'MID',
        archived: true,
        createdAt: anyString,
        updatedAt: anyString,
        sessionCount: 0,
        averageScore: null,
      });
    });

    it('gives the average overall score of the task results, rounded, and counts sessions without a result too', async () => {
      const { token, a, b } = await twoTasks();
      const players = [await registerUser(app), await registerUser(app), await registerUser(app)];
      ownUserIds.push(...players.map((player) => player.id));
      const scores: (number | null)[] = [58, 71, null];
      for (const [index, player] of players.entries()) {
        const score = scores[index] ?? null;
        await prisma.session.create({
          data: {
            userId: player.id,
            taskId: a,
            mode: 'SYSTEM_DESIGN',
            level: 'SENIOR',
            language: 'PL',
            liveNotes: true,
            definitionVersion: DEFINITION_VERSION,
            status: score === null ? 'ABANDONED' : 'COMPLETED',
            ...(score !== null && {
              evaluation: {
                create: { overallScore: score, strengths: ['a', 'b', 'c'], improvements: ['d', 'e', 'f'], createdAt: new Date() },
              },
            }),
          },
        });
      }

      const items = (await listTasks(`search=${token}`).expect(200)).body as { items: { id: string }[] };

      expect(items.items.find((item) => item.id === a)).toMatchObject({ sessionCount: 3, averageScore: 65 });
      expect(items.items.find((item) => item.id === b)).toMatchObject({ sessionCount: 0, averageScore: null });
    });

    it('filters by archived, level and mode', async () => {
      const { token, a, b } = await twoTasks();

      expect(ids((await listTasks(`search=${token}&archived=false`).expect(200)).body)).toEqual([a]);
      expect(ids((await listTasks(`search=${token}&archived=true`).expect(200)).body)).toEqual([b]);
      expect(ids((await listTasks(`search=${token}&level=MID`).expect(200)).body)).toEqual([b]);
      expect(ids((await listTasks(`search=${token}&mode=SYSTEM_DESIGN`).expect(200)).body)).toEqual([a, b]);
    });

    it('returns the requested page', async () => {
      const { token, b } = await twoTasks();

      const response = await listTasks(`search=${token}&page=2&limit=1`).expect(200);

      expect(response.body).toMatchObject({ total: 2, page: 2, limit: 1 });
      expect(ids(response.body)).toEqual([b]);
    });

    it('returns 400 with one details entry per bad query parameter', async () => {
      const response = await listTasks('mode=BUSINESS_CASE&level=GURU&archived=yes&page=0&limit=101&sort=title').expect(400);

      expect(fields(response.body)).toEqual(['archived', 'level', 'limit', 'mode', 'page', 'sort']);
    });
  });

  describe('PUT /api/tasks/:id', () => {
    it('edits a task (200) and returns the changed task', async () => {
      const id = await createdTaskId();
      const change = {
        title: `Kolejka zamówień po zmianie ${suiteToken}`,
        modes: ['SYSTEM_DESIGN'],
        expectedTopics: ['queue', 'idempotency', 'backpressure'],
        plannedRequirements: [...validTask.plannedRequirements, 'Klient chce anulować zamówienie w ciągu 5 minut.'],
      };

      const response = await updateTask(id, change).expect(200);

      expect(response.body).toMatchObject({ id, ...change, text: validTask.text, level: 'SENIOR', archived: false });
      expect(await prisma.task.findUniqueOrThrow({ where: { id } })).toMatchObject(change);
    });

    it('returns 400 with one details entry per bad field and changes nothing', async () => {
      const id = await createdTaskId();

      const response = await updateTask(id, { title: null, plannedRequirements: ['za krótko'], archived: 'tak' }).expect(400);

      expect(fields(response.body)).toEqual(['archived', 'plannedRequirements', 'title']);
      expect(await prisma.task.findUniqueOrThrow({ where: { id } })).toMatchObject({ title: validTask.title });
    });

    it('returns 404 for an unknown task id', async () => {
      const response = await updateTask('00000000-0000-0000-0000-000000000000', { title: 'Nowy tytuł' }).expect(404);

      expect(response.body).toMatchObject({ statusCode: 404 });
    });
  });

  describe('DELETE /api/tasks/:id and restore', () => {
    /**
     * Gives `player` a COMPLETED session on every active SENIOR task except `taskId`
     * that the player has not solved yet. The draw prefers unsolved tasks (spec 003/R3),
     * so it picks `taskId` whenever that task can be drawn. Called before each draw,
     * because other suites create SENIOR tasks at the same time.
     */
    async function solveAllBut(player: TestUser, taskId: string): Promise<void> {
      const others = await prisma.task.findMany({
        where: {
          archived: false,
          level: 'SENIOR',
          modes: { has: 'SYSTEM_DESIGN' },
          id: { not: taskId },
          sessions: { none: { userId: player.id, status: 'COMPLETED' } },
        },
      });
      for (const task of others) {
        await prisma.session.create({
          data: {
            userId: player.id,
            taskId: task.id,
            mode: 'SYSTEM_DESIGN',
            level: 'SENIOR',
            language: 'PL',
            liveNotes: true,
            definitionVersion: DEFINITION_VERSION,
            status: 'COMPLETED',
          },
        });
      }
    }

    /** Creates a session for `player`, deletes it again and returns the drawn task id. */
    async function drawnTaskId(player: TestUser, taskId: string): Promise<string> {
      await solveAllBut(player, taskId);
      const response = await request(app.getHttpServer())
        .post('/api/sessions')
        .set('Cookie', player.cookie)
        .send({ mode: 'SYSTEM_DESIGN', level: 'SENIOR' })
        .expect(201);
      const session = response.body as { id: string; task: { id: string } };
      await prisma.session.delete({ where: { id: session.id } });
      return session.task.id;
    }

    /** Ids of the player's NEW SENIOR tasks in GET /api/tasks/available (the user task list, spec 002/R5). */
    async function availableIds(player: TestUser): Promise<string[]> {
      const response = await request(app.getHttpServer())
        .get('/api/tasks/available?level=SENIOR&status=NEW&limit=100')
        .set('Cookie', player.cookie)
        .expect(200);
      return (response.body as { items: { id: string }[] }).items.map((item) => item.id);
    }

    it('archives the task (204) so it is not listed for users and never drawn, keeps its old sessions, and PUT archived false brings it back', async () => {
      await seedTasks(prisma);
      const id = await createdTaskId();
      const player = await registerUser(app);
      ownUserIds.push(player.id);
      const oldSession = await prisma.session.create({
        data: {
          userId: user.id,
          taskId: id,
          mode: 'SYSTEM_DESIGN',
          level: 'SENIOR',
          language: 'PL',
          liveNotes: true,
          definitionVersion: DEFINITION_VERSION,
          status: 'ABANDONED',
        },
      });
      expect(await drawnTaskId(player, id)).toBe(id);
      expect(await availableIds(player)).toContain(id);

      await request(app.getHttpServer()).delete(`/api/tasks/${id}`).set('Cookie', admin.cookie).expect(204);

      expect(await prisma.task.findUniqueOrThrow({ where: { id } })).toMatchObject({ archived: true });
      expect(await prisma.session.findUniqueOrThrow({ where: { id: oldSession.id } })).toMatchObject({ taskId: id });
      expect(await availableIds(player)).not.toContain(id);
      for (let attempt = 0; attempt < 3; attempt += 1) {
        expect(await drawnTaskId(player, id)).not.toBe(id);
      }

      const restored = await updateTask(id, { archived: false }).expect(200);

      expect(restored.body).toMatchObject({ id, archived: false, sessionCount: 1 });
      expect(await availableIds(player)).toContain(id);
      expect(await drawnTaskId(player, id)).toBe(id);
    });

    it('returns 404 for an unknown task id', async () => {
      await request(app.getHttpServer())
        .delete('/api/tasks/00000000-0000-0000-0000-000000000000')
        .set('Cookie', admin.cookie)
        .expect(404);
    });
  });

  describe('as a USER', () => {
    it('returns 403 on GET /api/tasks', async () => {
      const response = await request(app.getHttpServer()).get('/api/tasks').set('Cookie', user.cookie).expect(403);

      expect(response.body).toMatchObject({ statusCode: 403, error: 'Forbidden', message: 'Role ADMIN required' });
    });

    it('returns 403 on POST, PUT and DELETE and changes nothing', async () => {
      const id = await createdTaskId();
      // Count only tasks with this title: other suites create tasks in the same database.
      const sameTitle = { where: { title: validTask.title } };
      const before = await prisma.task.count(sameTitle);

      await createTask(validTask, user.cookie).expect(403);
      await updateTask(id, { title: 'Zmiana przez użytkownika' }, user.cookie).expect(403);
      await request(app.getHttpServer()).delete(`/api/tasks/${id}`).set('Cookie', user.cookie).expect(403);

      expect(await prisma.task.count(sameTitle)).toBe(before);
      expect(await prisma.task.findUniqueOrThrow({ where: { id } })).toMatchObject({
        title: validTask.title,
        archived: false,
      });
    });

    it('returns 403 before validation, also for invalid data and an unknown id', async () => {
      await createTask({ title: 'x' }, user.cookie).expect(403);
      await updateTask('00000000-0000-0000-0000-000000000000', { title: 'x' }, user.cookie).expect(403);
    });
  });

  it('returns 401 without login', async () => {
    await request(app.getHttpServer()).get('/api/tasks').expect(401);
    await request(app.getHttpServer()).post('/api/tasks').send(validTask).expect(401);
  });
});
