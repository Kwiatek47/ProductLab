import { INestApplication } from '@nestjs/common';
import { Redis } from 'ioredis';
import request from 'supertest';
import { App } from 'supertest/types';
import { progressCacheKey } from '../src/cache/cache-keys';
import { DEFINITION_VERSION, SYSTEM_DESIGN_PHASE } from '../src/catalog/definitions';
import { seedTasks } from '../src/catalog/seed-tasks';
import { EvaluationService } from '../src/evaluation/evaluation.service';
import type { SessionStatus } from '../src/generated/prisma/client';
import { PrismaService } from '../src/prisma/prisma.service';
import { REDIS } from '../src/redis/redis.module';
import { createTestApp } from './test-app';
import { registerUser, TestUser } from './users';

const CRITERIA = SYSTEM_DESIGN_PHASE.criteria;

/** GET /api/progress (spec 008/R4, R5) with real PostgreSQL and Redis. */
describe('GET /api/progress (real PostgreSQL and Redis)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let redis: Redis;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    redis = app.get(REDIS);
    await seedTasks(prisma);
  });

  afterAll(async () => {
    await app.close();
  });

  function progress(user: TestUser): request.Test {
    return request(app.getHttpServer()).get('/api/progress').set('Cookie', user.cookie);
  }

  async function activeTaskIds(): Promise<string[]> {
    const tasks = await prisma.task.findMany({
      where: { archived: false, modes: { has: 'SYSTEM_DESIGN' } },
      orderBy: { number: 'asc' },
      select: { id: true },
    });
    return tasks.map(({ id }) => id);
  }

  /**
   * A session of the user on the task. With `result`, a COMPLETED session with a stored result
   * of the given overall score and criterion scores, dated `date`.
   */
  async function addSession(
    user: TestUser,
    taskId: string,
    status: SessionStatus,
    result?: { overallScore: number; scores: number[]; date: string },
  ): Promise<string> {
    const session = await prisma.session.create({
      data: {
        userId: user.id,
        taskId,
        mode: 'SYSTEM_DESIGN',
        level: 'MID',
        language: 'PL',
        liveNotes: true,
        definitionVersion: DEFINITION_VERSION,
        status,
        ...(result && {
          evaluation: {
            create: {
              overallScore: result.overallScore,
              strengths: ['a', 'b', 'c'],
              improvements: ['d', 'e', 'f'],
              createdAt: new Date(result.date),
              criterionScores: {
                create: CRITERIA.map((criterion, order) => ({
                  order,
                  phaseKey: SYSTEM_DESIGN_PHASE.key,
                  criterionKey: criterion.key,
                  criterionName: criterion.name,
                  score: result.scores[order] ?? 3,
                  justification: 'ok',
                })),
              },
            },
          },
        }),
      },
    });
    return session.id;
  }

  it('gives 3 sessions, average 65, change +8, solved and active tasks, and one score list per criterion in date order (008/A4)', async () => {
    const user = await registerUser(app);
    const other = await registerUser(app);
    const [taskA, taskB, taskC] = await activeTaskIds();
    if (!taskA || !taskB || !taskC) throw new Error('The seed has fewer than 3 System Design tasks');
    const first = await addSession(user, taskA, 'COMPLETED', { overallScore: 58, scores: [3, 3, 3], date: '2026-11-20T10:00:00Z' });
    const second = await addSession(user, taskB, 'COMPLETED', { overallScore: 71, scores: [4, 4, 4], date: '2026-11-21T10:00:00Z' });
    const third = await addSession(user, taskA, 'COMPLETED', { overallScore: 66, scores: [4, 3, 4], date: '2026-11-22T10:00:00Z' });
    // Not counted: a session without a result, a failed evaluation, and the result of another user.
    await addSession(user, taskC, 'ABANDONED');
    await addSession(user, taskC, 'EVALUATION_FAILED');
    await addSession(other, taskC, 'COMPLETED', { overallScore: 100, scores: [5, 5, 5], date: '2026-11-23T10:00:00Z' });
    const activeTasks = await prisma.task.count({ where: { archived: false } });

    const response = await progress(user).expect(200);

    const dates = ['2026-11-20T10:00:00.000Z', '2026-11-21T10:00:00.000Z', '2026-11-22T10:00:00.000Z'];
    const sessions = [first, second, third];
    const scoresOf = (scores: number[]) =>
      scores.map((score, index) => ({ sessionId: sessions[index], date: dates[index], score }));
    expect(response.body).toEqual({
      sessions: 3,
      averageScore: 65,
      scoreChange: 8,
      solvedTasks: 2,
      activeTasks,
      criteria: [
        { key: 'components_responsibilities', name: 'Komponenty i odpowiedzialności', scores: scoresOf([3, 4, 4]) },
        { key: 'scaling', name: 'Skalowanie', scores: scoresOf([3, 4, 3]) },
        { key: 'requirement_reaction', name: 'Reakcja na nowe wymagania', scores: scoresOf([3, 4, 4]) },
      ],
    });
  });

  it('gives zero sessions, null average and change, and no criteria without a COMPLETED session', async () => {
    const user = await registerUser(app);
    const [taskA] = await activeTaskIds();
    if (!taskA) throw new Error('The seed has no System Design task');
    await addSession(user, taskA, 'ABANDONED');

    const response = await progress(user).expect(200);

    expect(response.body).toEqual({
      sessions: 0,
      averageScore: null,
      scoreChange: null,
      solvedTasks: 0,
      activeTasks: await prisma.task.count({ where: { archived: false } }),
      criteria: [],
    });
  });

  it('does not count a solved task that is archived', async () => {
    const user = await registerUser(app);
    const archived = await prisma.task.create({
      data: {
        title: 'Archived progress task',
        text: 'A task archived after the user solved it.',
        modes: ['SYSTEM_DESIGN'],
        level: 'MID',
        expectedTopics: ['x'],
        plannedRequirements: ['a', 'b', 'c'],
        archived: true,
      },
    });
    try {
      await addSession(user, archived.id, 'COMPLETED', { overallScore: 50, scores: [3, 3, 3], date: '2026-11-20T10:00:00Z' });

      const response = await progress(user).expect(200);

      expect(response.body).toMatchObject({ sessions: 1, solvedTasks: 0 });
    } finally {
      await prisma.session.deleteMany({ where: { taskId: archived.id } });
      await prisma.task.delete({ where: { id: archived.id } });
    }
  });

  describe('cache in Redis (008/A5, R5)', () => {
    async function firstTask(): Promise<string> {
      const [taskA] = await activeTaskIds();
      if (!taskA) throw new Error('The seed has no System Design task');
      return taskA;
    }

    /** A result written straight to PostgreSQL: the app does not know about it, so the cache is not deleted. */
    function hiddenResult(user: TestUser, taskId: string): Promise<string> {
      return addSession(user, taskId, 'COMPLETED', { overallScore: 100, scores: [5, 5, 5], date: '2026-11-23T10:00:00Z' });
    }

    it('serves a second call within 10 minutes from Redis, and the entry expires after at most 10 minutes', async () => {
      const user = await registerUser(app);
      const taskId = await firstTask();
      await addSession(user, taskId, 'COMPLETED', { overallScore: 58, scores: [3, 3, 3], date: '2026-11-20T10:00:00Z' });
      expect((await progress(user).expect(200)).body).toMatchObject({ sessions: 1, averageScore: 58 });
      await hiddenResult(user, taskId);

      const second = await progress(user).expect(200);

      expect(second.body).toMatchObject({ sessions: 1, averageScore: 58 });
      const ttl = await redis.ttl(progressCacheKey(user.id));
      expect(ttl).toBeGreaterThan(0);
      expect(ttl).toBeLessThanOrEqual(600);
    });

    it('keeps the entries of users apart', async () => {
      const user = await registerUser(app);
      const other = await registerUser(app);
      const taskId = await firstTask();
      await addSession(user, taskId, 'COMPLETED', { overallScore: 58, scores: [3, 3, 3], date: '2026-11-20T10:00:00Z' });
      await progress(user).expect(200);

      expect((await progress(other).expect(200)).body).toMatchObject({ sessions: 0 });
    });

    it('reads PostgreSQL again after the user gets a new result', async () => {
      const user = await registerUser(app);
      const taskId = await firstTask();
      await addSession(user, taskId, 'COMPLETED', { overallScore: 58, scores: [3, 3, 3], date: '2026-11-20T10:00:00Z' });
      await progress(user).expect(200);
      await hiddenResult(user, taskId);
      const sessionId = await evaluatingSession(user);

      // The fake LLM gives 4 on every criterion: overall score 75.
      await app.get(EvaluationService).evaluate(sessionId);

      expect((await prisma.session.findUniqueOrThrow({ where: { id: sessionId } })).status).toBe('COMPLETED');
      expect((await progress(user).expect(200)).body).toMatchObject({ sessions: 3, scoreChange: 75 - 58 });
    });

    it('reads PostgreSQL again after the user deletes a session', async () => {
      const user = await registerUser(app);
      const taskId = await firstTask();
      await addSession(user, taskId, 'COMPLETED', { overallScore: 58, scores: [3, 3, 3], date: '2026-11-20T10:00:00Z' });
      await progress(user).expect(200);
      await hiddenResult(user, taskId);
      const created = await request(app.getHttpServer())
        .post('/api/sessions')
        .set('Cookie', user.cookie)
        .send({ mode: 'SYSTEM_DESIGN', level: 'MID' })
        .expect(201);
      expect((await progress(user).expect(200)).body).toMatchObject({ sessions: 1 });

      await request(app.getHttpServer())
        .delete(`/api/sessions/${(created.body as { id: string }).id}`)
        .set('Cookie', user.cookie)
        .expect(204);

      expect((await progress(user).expect(200)).body).toMatchObject({ sessions: 2, averageScore: 79 });
    });

    it('reads PostgreSQL again after the user deletes a COMPLETED session from the history (008/A5)', async () => {
      const user = await registerUser(app);
      const taskId = await firstTask();
      await addSession(user, taskId, 'COMPLETED', { overallScore: 58, scores: [3, 3, 3], date: '2026-11-20T10:00:00Z' });
      const deleted = await addSession(user, taskId, 'COMPLETED', { overallScore: 71, scores: [4, 4, 3], date: '2026-11-21T10:00:00Z' });
      expect((await progress(user).expect(200)).body).toMatchObject({ sessions: 2, averageScore: 65 });
      expect(await redis.exists(progressCacheKey(user.id))).toBe(1);

      await request(app.getHttpServer()).delete(`/api/sessions/${deleted}`).set('Cookie', user.cookie).expect(204);

      expect(await redis.exists(progressCacheKey(user.id))).toBe(0);
      expect((await progress(user).expect(200)).body).toMatchObject({ sessions: 1, averageScore: 58 });
    });

    it('keeps the entry when a delete is refused', async () => {
      const user = await registerUser(app);
      const taskId = await firstTask();
      await addSession(user, taskId, 'COMPLETED', { overallScore: 58, scores: [3, 3, 3], date: '2026-11-20T10:00:00Z' });
      const inProgress = await addSession(user, taskId, 'IN_PROGRESS');
      await progress(user).expect(200);
      await hiddenResult(user, taskId);

      // IN_PROGRESS cannot be deleted (spec 008/R3).
      await request(app.getHttpServer()).delete(`/api/sessions/${inProgress}`).set('Cookie', user.cookie).expect(409);

      expect((await progress(user).expect(200)).body).toMatchObject({ sessions: 1 });
    });

    /** An EVALUATING session with a phase that ran, as the end leaves it (spec 007). */
    async function evaluatingSession(user: TestUser): Promise<string> {
      const created = await request(app.getHttpServer())
        .post('/api/sessions')
        .set('Cookie', user.cookie)
        .send({ mode: 'SYSTEM_DESIGN', level: 'MID' })
        .expect(201);
      const sessionId = (created.body as { id: string }).id;
      const startedAt = new Date(Date.now() - 10 * 60_000);
      const endedAt = new Date();
      const phase = await prisma.sessionPhase.update({
        where: { sessionId_order: { sessionId, order: 0 } },
        data: { status: 'DONE', startedAt, endedAt },
      });
      await prisma.message.create({ data: { sessionPhaseId: phase.id, role: 'USER', text: 'Serwis i baza.', createdAt: startedAt } });
      await prisma.session.update({ where: { id: sessionId }, data: { status: 'EVALUATING', startedAt, endedAt } });
      return sessionId;
    }
  });

  it('returns 401 without login', async () => {
    await request(app.getHttpServer()).get('/api/progress').expect(401);
  });
});
