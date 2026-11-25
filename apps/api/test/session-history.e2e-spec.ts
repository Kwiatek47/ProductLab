import { INestApplication } from '@nestjs/common';
import { Redis } from 'ioredis';
import request from 'supertest';
import { App } from 'supertest/types';
import { seedTasks } from '../src/catalog/seed-tasks';
import { SessionStatus } from '../src/generated/prisma/client';
import { PrismaService } from '../src/prisma/prisma.service';
import { REDIS } from '../src/redis/redis.module';
import { coveredTopicsKey } from '../src/sessions/covered-topics.store';
import { liveBoardKey } from '../src/sessions/live-board.store';
import { liveSessionKey, voiceOutputKey } from '../src/sessions/session-state.store';
import { anyString } from './matchers';
import { createTestApp } from './test-app';
import { registerUser, TestUser } from './users';

/** Session details and the history delete (spec 008/R2, R3, R6). */
describe('Session history (real PostgreSQL and Redis)', () => {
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

  const BOARD = {
    nodes: [{ id: 'n1', type: 'service', position: { x: 10, y: 20 }, data: { text: 'API' } }],
    edges: [],
  };

  /**
   * An ended session of the user with a board, two messages, one released and
   * one planned requirement, a live note and a result.
   */
  async function pastSession(user: TestUser, status: SessionStatus = 'COMPLETED') {
    const created = await request(app.getHttpServer())
      .post('/api/sessions')
      .set('Cookie', user.cookie)
      .send({ mode: 'SYSTEM_DESIGN', level: 'MID' })
      .expect(201);
    const sessionId = (created.body as { id: string }).id;
    const startedAt = new Date('2026-11-24T10:00:00.000Z');
    const endedAt = new Date('2026-11-24T10:12:00.000Z');
    await prisma.session.update({
      where: { id: sessionId },
      data: { status, startedAt, deadlineAt: new Date('2026-11-24T10:15:00.000Z'), endedAt },
    });
    const phase = await prisma.sessionPhase.findFirstOrThrow({ where: { sessionId } });
    await prisma.sessionPhase.update({
      where: { id: phase.id },
      data: { status: 'DONE', startedAt, endsAt: new Date('2026-11-24T10:15:00.000Z'), endedAt, board: BOARD, boardVersion: 3 },
    });
    await prisma.message.create({
      data: { sessionPhaseId: phase.id, role: 'AGENT', source: 'TEXT', text: 'Od czego zaczniesz?', createdAt: startedAt },
    });
    await prisma.message.create({
      data: { sessionPhaseId: phase.id, role: 'USER', source: 'TEXT', text: 'Od API.', createdAt: new Date('2026-11-24T10:01:00.000Z') },
    });
    // The session gets 1 or 2 planned requirements at random: replace them with one released and one planned.
    await prisma.requirement.deleteMany({ where: { sessionId } });
    const released = await prisma.requirement.create({
      data: { sessionId, sessionPhaseId: phase.id, text: 'Dodaj limit zapytań.', releasedAt: new Date('2026-11-24T10:05:00.000Z') },
    });
    const planned = await prisma.requirement.create({ data: { sessionId, text: 'Ukryte wymaganie na później.' } });
    await prisma.observation.create({
      data: {
        sessionPhaseId: phase.id,
        criterionKey: 'scaling',
        sentiment: 'POSITIVE',
        text: 'Dobry podział na serwisy.',
        createdAt: new Date('2026-11-24T10:06:00.000Z'),
      },
    });
    if (status === 'COMPLETED') {
      await prisma.evaluation.create({
        data: {
          sessionId,
          overallScore: 66,
          strengths: ['a', 'b', 'c'],
          improvements: ['d', 'e', 'f'],
          createdAt: endedAt,
          criterionScores: {
            create: [{ order: 0, phaseKey: 'system_design', criterionKey: 'scaling', criterionName: 'Skalowanie', score: 4, justification: 'ok' }],
          },
        },
      });
    }
    const task = await prisma.task.findFirstOrThrow({ where: { sessions: { some: { id: sessionId } } } });
    return { sessionId, phaseId: phase.id, task, released, planned };
  }

  function details(user: TestUser, sessionId: string): request.Test {
    return request(app.getHttpServer()).get(`/api/sessions/${sessionId}`).set('Cookie', user.cookie);
  }

  describe('GET /api/sessions/:id', () => {
    it('returns the conversation, the boards, the released requirements and the live notes of an own session, without hidden notes (008/A2)', async () => {
      const user = await registerUser(app);
      const { sessionId, phaseId, task, released, planned } = await pastSession(user);

      const response = await details(user, sessionId).expect(200);

      expect(response.body).toMatchObject({
        id: sessionId,
        status: 'COMPLETED',
        mode: 'SYSTEM_DESIGN',
        language: 'PL',
        task: { id: task.id, number: task.number, title: task.title, text: task.text },
        startedAt: '2026-11-24T10:00:00.000Z',
        endedAt: '2026-11-24T10:12:00.000Z',
        phases: [
          {
            id: phaseId,
            key: 'system_design',
            name: 'Projekt systemu',
            status: 'DONE',
            board: BOARD,
            boardVersion: 3,
            startedAt: '2026-11-24T10:00:00.000Z',
            endedAt: '2026-11-24T10:12:00.000Z',
          },
        ],
        messages: [
          { id: anyString, role: 'AGENT', source: 'TEXT', text: 'Od czego zaczniesz?', createdAt: '2026-11-24T10:00:00.000Z' },
          { id: anyString, role: 'USER', source: 'TEXT', text: 'Od API.', createdAt: '2026-11-24T10:01:00.000Z' },
        ],
        requirements: [{ id: released.id, text: 'Dodaj limit zapytań.', phaseId, releasedAt: '2026-11-24T10:05:00.000Z' }],
        observations: [
          {
            phaseId,
            criterion: 'scaling',
            criterionName: 'Skalowanie',
            sentiment: 'POSITIVE',
            text: 'Dobry podział na serwisy.',
          },
        ],
      });
      const text = JSON.stringify(response.body);
      expect(text).not.toContain('expectedTopics');
      expect(text).not.toContain('plannedRequirements');
      for (const topic of task.expectedTopics) expect(text).not.toContain(topic);
      expect(text).not.toContain(planned.text);
    });

    it('returns 404 for the session of another user (008/A2, R6)', async () => {
      const owner = await registerUser(app);
      const other = await registerUser(app);
      const { sessionId } = await pastSession(owner);

      const response = await details(other, sessionId).expect(404);

      expect(response.body).toMatchObject({ message: 'Session not found' });
    });

    it('returns 404 for an unknown id and 401 without login', async () => {
      const user = await registerUser(app);

      await details(user, 'not-a-session').expect(404);
      await request(app.getHttpServer()).get('/api/sessions/not-a-session').expect(401);
    });
  });

  describe('DELETE /api/sessions/:id (history)', () => {
    function deleteSession(user: TestUser, sessionId: string): request.Test {
      return request(app.getHttpServer()).delete(`/api/sessions/${sessionId}`).set('Cookie', user.cookie);
    }

    /** Rows of the session and of everything below it. */
    async function rowsOf(sessionId: string) {
      return {
        Session: await prisma.session.count({ where: { id: sessionId } }),
        SessionPhase: await prisma.sessionPhase.count({ where: { sessionId } }),
        Message: await prisma.message.count({ where: { sessionPhase: { sessionId } } }),
        Requirement: await prisma.requirement.count({ where: { sessionId } }),
        Observation: await prisma.observation.count({ where: { sessionPhase: { sessionId } } }),
        Evaluation: await prisma.evaluation.count({ where: { sessionId } }),
        CriterionScore: await prisma.criterionScore.count({ where: { evaluation: { sessionId } } }),
      };
    }

    const NONE = { Session: 0, SessionPhase: 0, Message: 0, Requirement: 0, Observation: 0, Evaluation: 0, CriterionScore: 0 };

    it('deletes an own COMPLETED session with its phases, messages, requirements, notes and result (204) (008/A3)', async () => {
      const user = await registerUser(app);
      const { sessionId } = await pastSession(user, 'COMPLETED');
      expect(await rowsOf(sessionId)).toEqual({
        Session: 1,
        SessionPhase: 1,
        Message: 2,
        Requirement: 2,
        Observation: 1,
        Evaluation: 1,
        CriterionScore: 1,
      });

      await deleteSession(user, sessionId).expect(204);

      expect(await rowsOf(sessionId)).toEqual(NONE);
      await details(user, sessionId).expect(404);
    });

    it.each(['EVALUATING', 'EVALUATION_FAILED', 'ABANDONED'] as const)(
      'deletes an own %s session (204) (008/A3)',
      async (status) => {
        const user = await registerUser(app);
        const { sessionId } = await pastSession(user, status);

        await deleteSession(user, sessionId).expect(204);

        expect(await rowsOf(sessionId)).toEqual(NONE);
      },
    );

    it('deletes live state keys that a racing write left in Redis (008/R3)', async () => {
      const user = await registerUser(app);
      const { sessionId } = await pastSession(user, 'EVALUATING');
      const keys = [liveSessionKey(sessionId), liveBoardKey(sessionId), coveredTopicsKey(sessionId), voiceOutputKey(sessionId)];
      for (const key of keys) await redis.set(key, 'left over');

      await deleteSession(user, sessionId).expect(204);

      expect(await redis.exists(...keys)).toBe(0);
    });

    it('returns 409 for an own IN_PROGRESS session and keeps it (008/A3)', async () => {
      const user = await registerUser(app);
      const { sessionId } = await pastSession(user, 'IN_PROGRESS');

      const response = await deleteSession(user, sessionId).expect(409);

      expect(response.body).toMatchObject({ message: 'A session in progress cannot be deleted' });
      expect((await rowsOf(sessionId)).Session).toBe(1);
      // A session in progress with a past deadline would be ended by the next app instance.
      await prisma.session.delete({ where: { id: sessionId } });
    });

    it('returns 404 for the session of another user and keeps it (008/R6)', async () => {
      const owner = await registerUser(app);
      const other = await registerUser(app);
      const { sessionId } = await pastSession(owner);

      await deleteSession(other, sessionId).expect(404);

      expect((await rowsOf(sessionId)).Session).toBe(1);
    });

    describe('with the precondition ?status=CREATED ("Wróć" in the brief)', () => {
      it('deletes a CREATED session (204)', async () => {
        const user = await registerUser(app);
        const created = await request(app.getHttpServer())
          .post('/api/sessions')
          .set('Cookie', user.cookie)
          .send({ mode: 'SYSTEM_DESIGN', level: 'MID' })
          .expect(201);
        const sessionId = (created.body as { id: string }).id;

        await request(app.getHttpServer()).delete(`/api/sessions/${sessionId}?status=CREATED`).set('Cookie', user.cookie).expect(204);

        expect((await rowsOf(sessionId)).Session).toBe(0);
      });

      it('returns 409 for a COMPLETED session and keeps it with its result (a stale brief in another tab)', async () => {
        const user = await registerUser(app);
        const { sessionId } = await pastSession(user, 'COMPLETED');

        const response = await request(app.getHttpServer())
          .delete(`/api/sessions/${sessionId}?status=CREATED`)
          .set('Cookie', user.cookie)
          .expect(409);

        expect(response.body).toMatchObject({ message: 'The session is not CREATED' });
        expect(await rowsOf(sessionId)).toMatchObject({ Session: 1, Evaluation: 1 });
      });

      it('returns 400 for another precondition or an unknown query field', async () => {
        const user = await registerUser(app);
        const { sessionId } = await pastSession(user, 'COMPLETED');

        for (const query of ['status=COMPLETED', 'force=true']) {
          await request(app.getHttpServer()).delete(`/api/sessions/${sessionId}?${query}`).set('Cookie', user.cookie).expect(400);
        }
        expect((await rowsOf(sessionId)).Session).toBe(1);
      });
    });
  });
});
