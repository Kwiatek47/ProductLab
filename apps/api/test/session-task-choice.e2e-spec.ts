import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { App } from 'supertest/types';
import { Task } from '../src/generated/prisma/client';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp } from './test-app';
import { registerUser } from './users';

/** POST /api/sessions with a task the user picked from the list (spec 003/R2). */
describe('POST /api/sessions with taskId (real PostgreSQL)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const createdTaskIds: string[] = [];

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await prisma.session.deleteMany({ where: { taskId: { in: createdTaskIds } } });
    await prisma.task.deleteMany({ where: { id: { in: createdTaskIds } } });
    await app.close();
  });

  async function createTask(data: Partial<Pick<Task, 'level' | 'archived' | 'modes'>> = {}): Promise<Task> {
    const task = await prisma.task.create({
      data: {
        title: `Wybrane zadanie ${randomUUID()}`,
        text: 'Zaprojektuj system wybrany z listy zadań.',
        modes: ['SYSTEM_DESIGN'],
        level: 'SENIOR',
        expectedTopics: ['temat'],
        plannedRequirements: ['Wymaganie numer 1.', 'Wymaganie numer 2.', 'Wymaganie numer 3.'],
        ...data,
      },
    });
    createdTaskIds.push(task.id);
    return task;
  }

  function createSession(cookie: string, body: Record<string, unknown>): request.Test {
    return request(app.getHttpServer()).post('/api/sessions').set('Cookie', cookie).send(body);
  }

  it('creates the session on the chosen task, with the level of the task', async () => {
    const user = await registerUser(app);
    const task = await createTask({ level: 'SENIOR' });

    const response = await createSession(user.cookie, { mode: 'SYSTEM_DESIGN', level: 'JUNIOR', taskId: task.id }).expect(201);

    expect(response.body).toMatchObject({
      status: 'CREATED',
      level: 'SENIOR',
      task: { id: task.id, number: task.number, title: task.title, text: task.text },
    });
  });

  it('returns 400 when the task does not support the mode, and creates nothing', async () => {
    const user = await registerUser(app);
    const task = await createTask({ modes: ['PRODUCT_SENSE'] });

    const response = await createSession(user.cookie, { mode: 'SYSTEM_DESIGN', level: 'SENIOR', taskId: task.id }).expect(400);

    expect(response.body).toMatchObject({ message: 'The task does not support this mode' });
    expect(await prisma.session.count({ where: { userId: user.id } })).toBe(0);
  });

  it('returns 404 for an archived task, and creates nothing', async () => {
    const user = await registerUser(app);
    const task = await createTask({ archived: true });

    await createSession(user.cookie, { mode: 'SYSTEM_DESIGN', level: 'SENIOR', taskId: task.id }).expect(404);

    expect(await prisma.session.count({ where: { userId: user.id } })).toBe(0);
  });

  it('returns 404 for an unknown task id', async () => {
    const user = await registerUser(app);

    await createSession(user.cookie, { mode: 'SYSTEM_DESIGN', level: 'SENIOR', taskId: randomUUID() }).expect(404);
  });

  it('returns 400 with a details entry for a task id that is not a UUID', async () => {
    const user = await registerUser(app);

    const response = await createSession(user.cookie, { mode: 'SYSTEM_DESIGN', level: 'SENIOR', taskId: 'task-1' }).expect(400);

    expect(response.body).toMatchObject({ details: [{ field: 'taskId', message: 'must be a UUID' }] });
  });

  it('returns 409 with the active session id before it checks the task', async () => {
    const user = await registerUser(app);
    const task = await createTask();
    const first = await createSession(user.cookie, { mode: 'SYSTEM_DESIGN', level: 'SENIOR', taskId: task.id }).expect(201);

    const response = await createSession(user.cookie, { mode: 'SYSTEM_DESIGN', level: 'SENIOR', taskId: randomUUID() }).expect(409);

    expect(response.body).toMatchObject({ activeSessionId: (first.body as { id: string }).id });
  });
});
