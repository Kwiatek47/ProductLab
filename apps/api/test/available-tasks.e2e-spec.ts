import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { App } from 'supertest/types';
import { DEFINITION_VERSION } from '../src/catalog/definitions';
import { seedTasks } from '../src/catalog/seed-tasks';
import { Level, SessionStatus, Task } from '../src/generated/prisma/client';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp } from './test-app';
import { registerUser, TestUser } from './users';

interface AvailableTask {
  id: string;
  number: number;
  title: string;
  text: string;
  modes: string[];
  level: Level;
  status: 'NEW' | 'TRIED' | 'SOLVED';
  bestScore: number | null;
}

interface AvailablePage {
  items: AvailableTask[];
  total: number;
  page: number;
  limit: number;
}

describe('GET /api/tasks/available (real PostgreSQL)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const createdTaskIds: string[] = [];
  const createdUserIds: string[] = [];

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    await seedTasks(prisma);
  });

  /**
   * Deletes only this suite's sessions and tasks. Other suites run at the same
   * time and may have drawn one of these tasks; their sessions stay, and such a
   * task is archived instead of deleted.
   */
  afterAll(async () => {
    await prisma.session.deleteMany({ where: { userId: { in: createdUserIds }, taskId: { in: createdTaskIds } } });
    await prisma.task.deleteMany({ where: { id: { in: createdTaskIds }, sessions: { none: {} } } });
    await prisma.task.updateMany({ where: { id: { in: createdTaskIds } }, data: { archived: true } });
    await app.close();
  });

  async function register(): Promise<TestUser> {
    const user = await registerUser(app);
    createdUserIds.push(user.id);
    return user;
  }

  async function createTask(data: Partial<Pick<Task, 'level' | 'archived' | 'modes'>> = {}): Promise<Task> {
    const task = await prisma.task.create({
      data: {
        title: `Zadanie testowe ${randomUUID()}`,
        text: 'Zaprojektuj system do testów listy zadań.',
        modes: ['SYSTEM_DESIGN'],
        level: 'MID',
        expectedTopics: ['ukryty temat'],
        plannedRequirements: ['Ukryte wymaganie 1.', 'Ukryte wymaganie 2.', 'Ukryte wymaganie 3.'],
        ...data,
      },
    });
    createdTaskIds.push(task.id);
    return task;
  }

  function addSession(user: TestUser, task: Task, status: SessionStatus) {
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
      },
    });
  }

  /** A COMPLETED session with its result (spec 007/R5). */
  async function addScoredSession(user: TestUser, task: Task, overallScore: number) {
    const session = await addSession(user, task, 'COMPLETED');
    await prisma.evaluation.create({
      data: { sessionId: session.id, overallScore, strengths: ['a', 'b', 'c'], improvements: ['d', 'e', 'f'], createdAt: new Date() },
    });
  }

  function available(user: TestUser, query = ''): request.Test {
    return request(app.getHttpServer()).get(`/api/tasks/available?limit=100${query}`).set('Cookie', user.cookie);
  }

  function itemOf(page: AvailablePage, task: Task): AvailableTask | undefined {
    return page.items.find((item) => item.id === task.id);
  }

  it('shows SOLVED for a task with a COMPLETED session, TRIED for an ABANDONED one and NEW otherwise, without hidden notes', async () => {
    const user = await register();
    const other = await register();
    const solved = await createTask();
    const tried = await createTask();
    const fresh = await createTask();
    await addSession(user, solved, 'COMPLETED');
    await addSession(user, solved, 'ABANDONED');
    await addSession(user, tried, 'ABANDONED');
    await addSession(other, fresh, 'COMPLETED');

    const response = await available(user).expect(200);
    const page = response.body as AvailablePage;

    expect(itemOf(page, solved)).toEqual({
      id: solved.id,
      number: solved.number,
      title: solved.title,
      text: solved.text,
      modes: ['SYSTEM_DESIGN'],
      level: 'MID',
      status: 'SOLVED',
      bestScore: null,
    });
    expect(itemOf(page, tried)?.status).toBe('TRIED');
    expect(itemOf(page, fresh)?.status).toBe('NEW');
    expect(JSON.stringify(response.body)).not.toMatch(/expectedTopics|plannedRequirements|Ukryte|ukryty/);
  });

  it('shows the best score 66 for a task with a COMPLETED session scored 66, and null without a result (002/A6)', async () => {
    const user = await register();
    const other = await register();
    const solved = await createTask();
    const tried = await createTask();
    const fresh = await createTask();
    await addScoredSession(user, solved, 66);
    await addScoredSession(user, solved, 41);
    await addSession(user, tried, 'ABANDONED');
    // Another user's better score does not count.
    await addScoredSession(other, solved, 90);

    const page = (await available(user).expect(200)).body as AvailablePage;

    expect(itemOf(page, solved)).toMatchObject({ status: 'SOLVED', bestScore: 66 });
    expect(itemOf(page, tried)).toMatchObject({ status: 'TRIED', bestScore: null });
    expect(itemOf(page, fresh)).toMatchObject({ status: 'NEW', bestScore: null });
  });

  it('filters by mode, level and own status, and returns only matching tasks', async () => {
    const user = await register();
    const solvedJunior = await createTask({ level: 'JUNIOR' });
    const newJunior = await createTask({ level: 'JUNIOR' });
    const otherMode = await createTask({ level: 'JUNIOR', modes: ['PRODUCT_SENSE'] });
    await addSession(user, solvedJunior, 'COMPLETED');

    const byLevel = (await available(user, '&level=JUNIOR').expect(200)).body as AvailablePage;
    const byMode = (await available(user, '&mode=SYSTEM_DESIGN').expect(200)).body as AvailablePage;
    const all = (await available(user, '&level=JUNIOR&mode=SYSTEM_DESIGN&status=NEW').expect(200)).body as AvailablePage;
    const solved = (await available(user, '&status=SOLVED').expect(200)).body as AvailablePage;

    expect(byLevel.items.every((item) => item.level === 'JUNIOR')).toBe(true);
    expect(byLevel.items.map((item) => item.id)).toEqual(expect.arrayContaining([solvedJunior.id, newJunior.id, otherMode.id]));
    expect(byMode.items.every((item) => item.modes.includes('SYSTEM_DESIGN'))).toBe(true);
    expect(itemOf(byMode, otherMode)).toBeUndefined();
    expect(all.items.every((item) => item.level === 'JUNIOR' && item.status === 'NEW')).toBe(true);
    expect(itemOf(all, newJunior)).toBeDefined();
    expect(itemOf(all, solvedJunior)).toBeUndefined();
    expect(solved.items.map((item) => item.id)).toEqual([solvedJunior.id]);
    expect(solved.total).toBe(1);
  });

  it('does not list an archived task', async () => {
    const user = await register();
    const archived = await createTask({ archived: true });

    const page = (await available(user).expect(200)).body as AvailablePage;

    expect(itemOf(page, archived)).toBeUndefined();
  });

  it('returns one page with the total, ordered by task number', async () => {
    const user = await register();
    const first = await createTask();
    const second = await createTask();
    await addSession(user, first, 'ABANDONED');
    await addSession(user, second, 'ABANDONED');

    const response = await request(app.getHttpServer())
      .get('/api/tasks/available?status=TRIED&page=2&limit=1')
      .set('Cookie', user.cookie)
      .expect(200);

    expect(response.body).toMatchObject({ total: 2, page: 2, limit: 1 });
    expect((response.body as AvailablePage).items.map((item) => item.id)).toEqual([second.id]);
  });

  it('uses page 1 and limit 20 by default', async () => {
    const user = await register();

    const response = await request(app.getHttpServer()).get('/api/tasks/available').set('Cookie', user.cookie).expect(200);

    expect(response.body).toMatchObject({ page: 1, limit: 20 });
  });

  it('returns 400 with one details entry per bad query field', async () => {
    const user = await register();

    const response = await request(app.getHttpServer())
      .get('/api/tasks/available?mode=BUSINESS_CASE&level=GURU&status=DONE&limit=101&page=0&archived=true')
      .set('Cookie', user.cookie)
      .expect(400);

    const fields = (response.body as { details: { field: string }[] }).details.map((detail) => detail.field);
    expect(fields.sort()).toEqual(['archived', 'level', 'limit', 'mode', 'page', 'status']);
  });

  it('returns 401 without login', async () => {
    await request(app.getHttpServer()).get('/api/tasks/available').expect(401);
  });
});
