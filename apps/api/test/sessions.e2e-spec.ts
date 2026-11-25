import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { DEFINITION_VERSION } from '../src/catalog/definitions';
import { seedTasks } from '../src/catalog/seed-tasks';
import { PrismaService } from '../src/prisma/prisma.service';
import { anyNumber, anyString } from './matchers';
import { createTestApp, FixedRandom } from './test-app';
import { registerUser } from './users';

describe('Sessions (real PostgreSQL and Redis)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const random = new FixedRandom();

  beforeAll(async () => {
    app = await createTestApp(undefined, { random });
    prisma = app.get(PrismaService);
    await seedTasks(prisma);
  });

  afterAll(async () => {
    await app.close();
  });

  function createSession(cookie: string, body: Record<string, unknown>): request.Test {
    return request(app.getHttpServer()).post('/api/sessions').set('Cookie', cookie).send(body);
  }

  describe('POST /api/sessions', () => {
    it('returns 201 with status CREATED, the phases in the mode order and the definition version', async () => {
      const user = await registerUser(app);

      const response = await createSession(user.cookie, { mode: 'SYSTEM_DESIGN', level: 'MID' }).expect(201);

      expect(response.body).toEqual({
        id: anyString,
        status: 'CREATED',
        mode: 'SYSTEM_DESIGN',
        level: 'MID',
        language: 'PL',
        liveNotes: true,
        definitionVersion: DEFINITION_VERSION,
        createdAt: anyString,
        task: { id: anyString, number: anyNumber, title: anyString, text: anyString },
        phases: [
          {
            id: anyString,
            order: 0,
            key: 'system_design',
            name: 'Projekt systemu',
            timeLimitSeconds: 900,
            status: 'PENDING',
          },
        ],
        totalSeconds: 900,
      });
      const stored = await prisma.session.findUniqueOrThrow({
        where: { id: (response.body as { id: string }).id },
        include: { phases: true, task: true },
      });
      expect(stored.userId).toBe(user.id);
      expect(stored.task.level).toBe('MID');
      expect(stored.task.modes).toContain('SYSTEM_DESIGN');
      expect(stored.phases.map((phase) => phase.phaseKey)).toEqual(['system_design']);
    });

    it.each([
      [0, 1],
      [0.9, 2],
    ])('with random %d stores %d unreleased requirements taken from the task (003/A4)', async (value, count) => {
      const user = await registerUser(app);
      random.value = value;

      const response = await createSession(user.cookie, { mode: 'SYSTEM_DESIGN', level: 'MID' }).expect(201);
      random.value = 0;

      const stored = await prisma.session.findUniqueOrThrow({
        where: { id: (response.body as { id: string }).id },
        include: { requirements: true, task: true },
      });
      expect(stored.requirements).toHaveLength(count);
      for (const requirement of stored.requirements) {
        expect(stored.task.plannedRequirements).toContain(requirement.text);
        expect(requirement.releasedAt).toBeNull();
        expect(requirement.sessionPhaseId).toBeNull();
      }
      expect(new Set(stored.requirements.map((requirement) => requirement.text)).size).toBe(count);
      expect(response.body).not.toHaveProperty('requirements');
    });

    it.each(['CREATED', 'IN_PROGRESS'] as const)(
      'returns 409 with the active session id when a session is %s',
      async (status) => {
        const user = await registerUser(app);
        const first = await createSession(user.cookie, { mode: 'SYSTEM_DESIGN', level: 'JUNIOR' }).expect(201);
        const activeSessionId = (first.body as { id: string }).id;
        await prisma.session.update({ where: { id: activeSessionId }, data: { status } });

        const response = await createSession(user.cookie, { mode: 'SYSTEM_DESIGN', level: 'SENIOR' }).expect(409);

        expect(response.body).toMatchObject({ statusCode: 409, activeSessionId });
        expect(await prisma.session.count({ where: { userId: user.id } })).toBe(1);
      },
    );

    it('creates a new session when the earlier one is finished', async () => {
      const user = await registerUser(app);
      const first = await createSession(user.cookie, { mode: 'SYSTEM_DESIGN', level: 'JUNIOR' }).expect(201);
      await prisma.session.update({ where: { id: (first.body as { id: string }).id }, data: { status: 'COMPLETED' } });

      await createSession(user.cookie, { mode: 'SYSTEM_DESIGN', level: 'JUNIOR' }).expect(201);
    });

    it("uses the user's default language when the body has no language, and live notes on", async () => {
      const user = await registerUser(app);
      await prisma.user.update({ where: { id: user.id }, data: { defaultLanguage: 'EN' } });

      const response = await createSession(user.cookie, { mode: 'SYSTEM_DESIGN', level: 'MID' }).expect(201);

      expect(response.body).toMatchObject({ language: 'EN', liveNotes: true });
    });

    it('uses the language and live notes from the body', async () => {
      const user = await registerUser(app);

      const response = await createSession(user.cookie, {
        mode: 'SYSTEM_DESIGN',
        level: 'MID',
        language: 'EN',
        liveNotes: false,
      }).expect(201);

      expect(response.body).toMatchObject({ language: 'EN', liveNotes: false });
    });

    it('returns 400 with one details entry per bad field for an unknown mode, level and language', async () => {
      const user = await registerUser(app);

      const response = await createSession(user.cookie, { mode: 'BUSINESS_CASE', level: 'GURU', language: 'DE' }).expect(400);

      expect((response.body as { details: { field: string }[] }).details.map((detail) => detail.field).sort()).toEqual([
        'language',
        'level',
        'mode',
      ]);
    });

    it('draws the task the user has not solved, and one of the solved tasks when all are solved', async () => {
      const user = await registerUser(app);
      const matching = await prisma.task.findMany({
        where: { archived: false, level: 'JUNIOR', modes: { has: 'SYSTEM_DESIGN' } },
        orderBy: { number: 'asc' },
      });
      const unsolved = matching[matching.length - 1]!;
      const complete = (taskId: string) =>
        prisma.session.create({
          data: {
            userId: user.id,
            taskId,
            mode: 'SYSTEM_DESIGN',
            level: 'JUNIOR',
            language: 'PL',
            liveNotes: true,
            definitionVersion: DEFINITION_VERSION,
            status: 'COMPLETED',
          },
        });
      for (const task of matching.slice(0, -1)) await complete(task.id);
      random.value = 0;

      const first = await createSession(user.cookie, { mode: 'SYSTEM_DESIGN', level: 'JUNIOR' }).expect(201);

      expect((first.body as { task: { id: string } }).task.id).toBe(unsolved.id);

      await prisma.session.delete({ where: { id: (first.body as { id: string }).id } });
      await complete(unsolved.id);
      const second = await createSession(user.cookie, { mode: 'SYSTEM_DESIGN', level: 'JUNIOR' }).expect(201);

      expect(matching.map((task) => task.id)).toContain((second.body as { task: { id: string } }).task.id);
    });

    it('returns 404 "no task" without taskId when no active task matches the mode and level (spec 003, "Edge cases")', async () => {
      const user = await registerUser(app);
      const matching = await prisma.task.findMany({
        where: { archived: false, level: 'SENIOR', modes: { has: 'SYSTEM_DESIGN' } },
        select: { id: true },
      });
      const ids = matching.map((task) => task.id);
      await prisma.task.updateMany({ where: { id: { in: ids } }, data: { archived: true } });
      try {
        const response = await createSession(user.cookie, { mode: 'SYSTEM_DESIGN', level: 'SENIOR' }).expect(404);

        expect((response.body as { message: string }).message).toBe('no task');
        expect(await prisma.session.count({ where: { userId: user.id } })).toBe(0);
      } finally {
        await prisma.task.updateMany({ where: { id: { in: ids } }, data: { archived: false } });
      }
    });

    it('returns 401 without login', async () => {
      await request(app.getHttpServer()).post('/api/sessions').send({ mode: 'SYSTEM_DESIGN', level: 'MID' }).expect(401);
    });
  });

  describe('DELETE /api/sessions/:id', () => {
    function deleteSession(cookie: string, id: string): request.Test {
      return request(app.getHttpServer()).delete(`/api/sessions/${id}`).set('Cookie', cookie);
    }

    it('lets the owner delete a CREATED session (204) and then create a new one', async () => {
      const user = await registerUser(app);
      const created = await createSession(user.cookie, { mode: 'SYSTEM_DESIGN', level: 'MID' }).expect(201);
      const id = (created.body as { id: string }).id;

      await deleteSession(user.cookie, id).expect(204);

      expect(await prisma.session.findUnique({ where: { id } })).toBeNull();
      expect(await prisma.sessionPhase.count({ where: { sessionId: id } })).toBe(0);
      await createSession(user.cookie, { mode: 'SYSTEM_DESIGN', level: 'MID' }).expect(201);
    });

    it('returns 404 for a session of another user and keeps it', async () => {
      const owner = await registerUser(app);
      const other = await registerUser(app);
      const created = await createSession(owner.cookie, { mode: 'SYSTEM_DESIGN', level: 'MID' }).expect(201);
      const id = (created.body as { id: string }).id;

      await deleteSession(other.cookie, id).expect(404);

      expect(await prisma.session.findUnique({ where: { id } })).not.toBeNull();
    });

    it('returns 404 for an unknown id', async () => {
      const user = await registerUser(app);

      await deleteSession(user.cookie, 'not-a-session').expect(404);
    });

    // Ended sessions can be deleted from the history (spec 008/R3, test/session-history.e2e-spec.ts).
    it('returns 409 for a session in IN_PROGRESS and keeps it', async () => {
      const user = await registerUser(app);
      const created = await createSession(user.cookie, { mode: 'SYSTEM_DESIGN', level: 'MID' }).expect(201);
      const id = (created.body as { id: string }).id;
      await prisma.session.update({ where: { id }, data: { status: 'IN_PROGRESS' } });

      await deleteSession(user.cookie, id).expect(409);

      expect(await prisma.session.findUnique({ where: { id } })).not.toBeNull();
      // Without a deadline no app instance ends it; remove it so the user has no active session left.
      await prisma.session.delete({ where: { id } });
    });
  });
});
