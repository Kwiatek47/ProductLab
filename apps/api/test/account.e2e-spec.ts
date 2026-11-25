import { INestApplication } from '@nestjs/common';
import { Redis } from 'ioredis';
import { io, Socket } from 'socket.io-client';
import request from 'supertest';
import { App } from 'supertest/types';
import { loginSessionKey, userLoginSessionsKey } from '../src/auth/login-session.store';
import { availableTasksCacheKey, progressCacheKey } from '../src/cache/cache-keys';
import { seedTasks } from '../src/catalog/seed-tasks';
import { Prisma } from '../src/generated/prisma/client';
import { FakeLlmClient, interviewerReply } from '../src/llm/fake-llm.client';
import { PrismaService } from '../src/prisma/prisma.service';
import { REDIS } from '../src/redis/redis.module';
import { coveredTopicsKey } from '../src/sessions/covered-topics.store';
import { liveBoardKey } from '../src/sessions/live-board.store';
import { liveSessionKey, SessionStateStore, voiceOutputKey } from '../src/sessions/session-state.store';
import { SessionsService } from '../src/sessions/sessions.service';
import { createTestApp, uniqueClientIp } from './test-app';
import { registerUser, TEST_PASSWORD, TestUser } from './users';

interface Ack<T = unknown> {
  ok: boolean;
  data?: T;
  error?: { code: string; message: string };
}

/** Ids of everything one user owns, collected before the account delete. */
interface OwnedIds {
  userId: string;
  sessionIds: string[];
  phaseIds: string[];
  messageIds: string[];
  requirementIds: string[];
  observationIds: string[];
  evaluationIds: string[];
  criterionScoreIds: string[];
  loginSessionIds: string[];
}

describe('Profile and account (real PostgreSQL and Redis)', () => {
  let app: INestApplication<App>;
  let url: string;
  let prisma: PrismaService;
  let redis: Redis;
  const sockets: Socket[] = [];
  const llm = new FakeLlmClient();

  beforeAll(async () => {
    app = await createTestApp(undefined, { llm });
    await app.listen(0, '127.0.0.1');
    url = await app.getUrl();
    prisma = app.get(PrismaService);
    redis = app.get(REDIS);
    await seedTasks(prisma);
  });

  afterEach(() => {
    sockets.splice(0).forEach((socket) => socket.disconnect());
  });

  afterAll(async () => {
    await app.close();
  });

  function updateProfile(cookie: string, body: Record<string, unknown>): request.Test {
    return request(app.getHttpServer()).put('/api/users/me').set('Cookie', cookie).send(body);
  }

  function deleteAccount(cookie: string): request.Test {
    return request(app.getHttpServer()).delete('/api/users/me').set('Cookie', cookie);
  }

  function me(cookie: string): request.Test {
    return request(app.getHttpServer()).get('/api/auth/me').set('Cookie', cookie);
  }

  /** A second login of the same user: a second login session. */
  async function loginAgain(user: TestUser): Promise<string> {
    const response = await request(app.getHttpServer())
      .post('/api/auth/login')
      .set('X-Forwarded-For', uniqueClientIp())
      .send({ email: user.email, password: TEST_PASSWORD })
      .expect(200);
    const setCookie = (response.headers['set-cookie'] as unknown as string[])[0] ?? '';
    return setCookie.split(';')[0] ?? '';
  }

  async function connect(cookie: string): Promise<Socket> {
    const socket = io(url, { transports: ['websocket'], reconnection: false, extraHeaders: { Cookie: cookie } });
    sockets.push(socket);
    await new Promise<void>((resolve, reject) => {
      socket.once('connect', () => resolve());
      socket.once('connect_error', reject);
    });
    return socket;
  }

  function send<T = unknown>(socket: Socket, event: string, payload?: unknown): Promise<Ack<T>> {
    return payload === undefined
      ? (socket.emitWithAck(event) as Promise<Ack<T>>)
      : (socket.emitWithAck(event, payload) as Promise<Ack<T>>);
  }

  function nextAgentMessage(socket: Socket): Promise<void> {
    return new Promise((resolve) => {
      const listener = (message: { role: string }) => {
        if (message.role !== 'AGENT') return;
        socket.off('message:new', listener);
        resolve();
      };
      socket.on('message:new', listener);
    });
  }

  /** An earlier COMPLETED session of the user on the same task, with its result (spec 007/R5). */
  async function completedSession(userId: string, liveSessionId: string): Promise<void> {
    const live = await prisma.session.findUniqueOrThrow({ where: { id: liveSessionId } });
    await prisma.session.create({
      data: {
        userId,
        taskId: live.taskId,
        mode: live.mode,
        level: live.level,
        language: live.language,
        liveNotes: true,
        status: 'COMPLETED',
        definitionVersion: live.definitionVersion,
        evaluation: {
          create: {
            overallScore: 66,
            strengths: ['a', 'b', 'c'],
            improvements: ['d', 'e', 'f'],
            createdAt: new Date(),
            criterionScores: {
              create: [{ order: 0, phaseKey: 'system_design', criterionKey: 'scaling', criterionName: 'Skalowanie', score: 4, justification: 'ok' }],
            },
          },
        },
      },
    });
  }

  /**
   * A started session with a conversation, a live note, a covered topic and a
   * released requirement, joined by `socket`.
   */
  async function liveSession(user: TestUser, socket: Socket): Promise<string> {
    const created = await request(app.getHttpServer())
      .post('/api/sessions')
      .set('Cookie', user.cookie)
      .send({ mode: 'SYSTEM_DESIGN', level: 'MID' })
      .expect(201);
    const sessionId = (created.body as { id: string }).id;
    await send(socket, 'session:join', { sessionId });
    const firstQuestion = nextAgentMessage(socket);
    await send(socket, 'session:start');
    await firstQuestion;
    const { task } = await prisma.session.findUniqueOrThrow({ where: { id: sessionId }, include: { task: true } });
    // The answer has a live note (an Observation row) and a covered topic (`live-session-topics:<sessionId>`).
    llm.reply(
      interviewerReply('Dlaczego ten serwis?', {
        notes: [{ criterion: 'scaling', sentiment: 'POSITIVE', text: 'Dobry podział.' }],
        coveredTopics: task.expectedTopics.slice(0, 1),
      }),
    );
    const answer = nextAgentMessage(socket);
    await send(socket, 'message:send', { text: 'Zacznę od klienta i serwisu.' });
    await answer;
    const phase = await prisma.sessionPhase.findFirstOrThrow({ where: { sessionId } });
    // A board in the live state (spec 004): the delete must remove `live-board:<sessionId>` too.
    const board = await send(socket, 'board:update', {
      phaseId: phase.id,
      version: 1,
      nodes: [{ id: 'n1', type: 'service', position: { x: 0, y: 0 }, data: { text: 'API' } }],
      edges: [],
    });
    expect(board).toEqual({ ok: true, data: { phaseId: phase.id, version: 1 } });
    // The speaker switch off (spec 006/R8): the delete must remove `live-session:<sessionId>:voice-output` too.
    expect(await send(socket, 'voice:output', { enabled: false })).toEqual({ ok: true, data: { enabled: false } });
    // A released requirement. The release by time is tested in requirements-notes.e2e-spec.ts.
    await prisma.requirement.updateMany({ where: { sessionId }, data: { sessionPhaseId: phase.id, releasedAt: new Date() } });
    return sessionId;
  }

  async function ownedIds(userId: string, cookies: string[]): Promise<OwnedIds> {
    const sessions = await prisma.session.findMany({ where: { userId }, select: { id: true } });
    const phases = await prisma.sessionPhase.findMany({ where: { session: { userId } }, select: { id: true } });
    const messages = await prisma.message.findMany({
      where: { sessionPhase: { session: { userId } } },
      select: { id: true },
    });
    const requirements = await prisma.requirement.findMany({ where: { session: { userId } }, select: { id: true } });
    const observations = await prisma.observation.findMany({
      where: { sessionPhase: { session: { userId } } },
      select: { id: true },
    });
    const evaluations = await prisma.evaluation.findMany({ where: { session: { userId } }, select: { id: true } });
    const criterionScores = await prisma.criterionScore.findMany({
      where: { evaluation: { session: { userId } } },
      select: { id: true },
    });
    return {
      userId,
      sessionIds: sessions.map(({ id }) => id),
      phaseIds: phases.map(({ id }) => id),
      messageIds: messages.map(({ id }) => id),
      requirementIds: requirements.map(({ id }) => id),
      observationIds: observations.map(({ id }) => id),
      evaluationIds: evaluations.map(({ id }) => id),
      criterionScoreIds: criterionScores.map(({ id }) => id),
      loginSessionIds: cookies.map((cookie) => cookie.slice('productlab_session='.length)),
    };
  }

  /**
   * Rows left of the user, per table. The type lists every Prisma model, so a
   * new model does not compile until this test counts its rows (T19 ticket).
   */
  async function rowsLeft(ids: OwnedIds): Promise<Record<Prisma.ModelName, number>> {
    return {
      User: await prisma.user.count({ where: { id: ids.userId } }),
      // Catalog data, not user data: tasks stay.
      Task: 0,
      Session: await prisma.session.count({ where: { id: { in: ids.sessionIds } } }),
      SessionPhase: await prisma.sessionPhase.count({ where: { id: { in: ids.phaseIds } } }),
      Message: await prisma.message.count({ where: { id: { in: ids.messageIds } } }),
      Requirement: await prisma.requirement.count({ where: { id: { in: ids.requirementIds } } }),
      Observation: await prisma.observation.count({ where: { id: { in: ids.observationIds } } }),
      Evaluation: await prisma.evaluation.count({ where: { id: { in: ids.evaluationIds } } }),
      CriterionScore: await prisma.criterionScore.count({ where: { id: { in: ids.criterionScoreIds } } }),
    };
  }

  /** Redis keys whose name or value holds an id of the user, a session or a login session. */
  async function redisKeysOf(ids: OwnedIds): Promise<string[]> {
    const needles = [ids.userId, ...ids.sessionIds, ...ids.loginSessionIds];
    const found: string[] = [];
    let cursor = '0';
    do {
      const [nextCursor, keys] = await redis.scan(cursor, 'COUNT', 1000);
      cursor = nextCursor;
      for (const key of keys) {
        const type = await redis.type(key);
        const values =
          type === 'string' ? [(await redis.get(key)) ?? ''] : type === 'set' ? await redis.smembers(key) : [];
        if ([key, ...values].some((text) => needles.some((needle) => text.includes(needle)))) found.push(key);
      }
    } while (cursor !== '0');
    return found;
  }

  describe('PUT /api/users/me', () => {
    it('changes the display name and the default language', async () => {
      const user = await registerUser(app);

      const response = await updateProfile(user.cookie, { displayName: 'Jan Kowalski', defaultLanguage: 'EN' }).expect(
        200,
      );

      expect(response.body).toEqual({
        id: user.id,
        email: user.email,
        displayName: 'Jan Kowalski',
        role: 'USER',
        defaultLanguage: 'EN',
      });
      expect((await me(user.cookie).expect(200)).body).toEqual(response.body);
    });

    it.each([
      ['a language outside PL and EN', { displayName: 'Jan', defaultLanguage: 'DE' }, 'defaultLanguage', 'must be PL or EN'],
      ['no language', { displayName: 'Jan' }, 'defaultLanguage', 'must be PL or EN'],
      ['a blank display name', { displayName: '   ', defaultLanguage: 'PL' }, 'displayName', 'must not be blank'],
      [
        'a 41-character display name',
        { displayName: 'a'.repeat(41), defaultLanguage: 'PL' },
        'displayName',
        'must have 1 to 40 characters',
      ],
      ['an unknown field', { displayName: 'Jan', defaultLanguage: 'PL', role: 'ADMIN' }, 'role', 'is not allowed'],
    ])('returns 400 for %s and changes nothing', async (_case, body, field, message) => {
      const user = await registerUser(app);

      const response = await updateProfile(user.cookie, body).expect(400);

      expect(response.body).toEqual({
        statusCode: 400,
        error: 'Bad Request',
        message: 'Validation failed',
        details: [{ field, message }],
      });
      expect((await me(user.cookie).expect(200)).body).toMatchObject({
        displayName: 'Anna Nowak',
        defaultLanguage: 'PL',
        role: 'USER',
      });
    });

    it('returns 401 without a login cookie', async () => {
      await request(app.getHttpServer())
        .put('/api/users/me')
        .send({ displayName: 'Jan', defaultLanguage: 'PL' })
        .expect(401);
    });
  });

  describe('DELETE /api/users/me', () => {
    it('leaves no rows and no Redis keys of the user, closes the live session socket, and the old cookies return 401', async () => {
      const user = await registerUser(app);
      const secondCookie = await loginAgain(user);
      const socket = await connect(user.cookie);
      const sessionId = await liveSession(user, socket);
      await completedSession(user.id, sessionId);
      const ids = await ownedIds(user.id, [user.cookie, secondCookie]);
      const { taskId } = await prisma.session.findUniqueOrThrow({ where: { id: sessionId } });
      expect(ids.messageIds.length).toBeGreaterThanOrEqual(3);
      expect(ids.observationIds).toHaveLength(1);
      expect(ids.evaluationIds).toHaveLength(1);
      expect(ids.criterionScoreIds).toHaveLength(1);
      expect(ids.requirementIds.length).toBeGreaterThanOrEqual(1);
      // The progress cache entry of the user (spec 008/R5): the delete must remove `cache:progress:<userId>` too.
      expect((await request(app.getHttpServer()).get('/api/progress').set('Cookie', user.cookie).expect(200)).body).toMatchObject({
        sessions: 1,
      });
      // The available task list entry of the user (spec 002/R9).
      await request(app.getHttpServer()).get('/api/tasks/available').set('Cookie', user.cookie).expect(200);
      expect(await redisKeysOf(ids)).toEqual(
        expect.arrayContaining([
          progressCacheKey(user.id),
          availableTasksCacheKey(user.id),
          liveSessionKey(sessionId),
          liveBoardKey(sessionId),
          coveredTopicsKey(sessionId),
          voiceOutputKey(sessionId),
        ]),
      );
      const disconnected = new Promise<string>((resolve) => socket.once('disconnect', resolve));

      const response = await deleteAccount(user.cookie).expect(204);

      expect(response.headers['set-cookie']).toEqual([expect.stringContaining('productlab_session=;')]);
      expect(await disconnected).toBe('io server disconnect');
      expect(await rowsLeft(ids)).toEqual({
        User: 0,
        Task: 0,
        Session: 0,
        SessionPhase: 0,
        Message: 0,
        Requirement: 0,
        Observation: 0,
        Evaluation: 0,
        CriterionScore: 0,
      });
      expect(await prisma.task.count({ where: { id: taskId } })).toBe(1);
      expect(await redisKeysOf(ids)).toEqual([]);
      await me(user.cookie).expect(401);
      await me(secondCookie).expect(401);
    });

    it('returns 409 for the only admin and deletes nothing; after another user gets ADMIN it returns 204', async () => {
      // Admins of other tests would make this admin not the only one. They get their role back at the end.
      const otherAdmins = await prisma.user.findMany({ where: { role: 'ADMIN' }, select: { id: true } });
      await prisma.user.updateMany({ where: { role: 'ADMIN' }, data: { role: 'USER' } });
      try {
        const admin = await registerUser(app);
        await prisma.user.update({ where: { id: admin.id }, data: { role: 'ADMIN' } });

        const refused = await deleteAccount(admin.cookie).expect(409);

        expect(refused.body).toEqual({
          statusCode: 409,
          error: 'Conflict',
          message: 'The only admin cannot delete the account',
        });
        expect(await prisma.user.count({ where: { id: admin.id } })).toBe(1);
        await me(admin.cookie).expect(200);

        const secondAdmin = await registerUser(app);
        await prisma.user.update({ where: { id: secondAdmin.id }, data: { role: 'ADMIN' } });

        await deleteAccount(admin.cookie).expect(204);
        expect(await prisma.user.count({ where: { id: admin.id } })).toBe(0);
        await prisma.user.update({ where: { id: secondAdmin.id }, data: { role: 'USER' } });
      } finally {
        await prisma.user.updateMany({
          where: { id: { in: otherAdmins.map(({ id }) => id) } },
          data: { role: 'ADMIN' },
        });
      }
    });

    it('returns 401 without a login cookie', async () => {
      await request(app.getHttpServer()).delete('/api/users/me').expect(401);
    });

    it('leaves no live state when a harness turn reads the session just before the delete', async () => {
      const user = await registerUser(app);
      const socket = await connect(user.cookie);
      const sessionId = await liveSession(user, socket);
      const store = app.get(SessionStateStore);
      const realGet = store.get.bind(store);
      // The turn read the session row; the account delete runs before it reads the live state.
      const get = jest.spyOn(store, 'get').mockImplementationOnce(async (id) => {
        await deleteAccount(user.cookie).expect(204);
        return realGet(id);
      });

      await expect(app.get(SessionsService).loadTurn(sessionId)).rejects.toThrow('Session not found');

      get.mockRestore();
      expect(await redis.exists(liveSessionKey(sessionId))).toBe(0);
    });
  });

  describe('login session index', () => {
    it('lists the login sessions of a user, and logout removes its own id', async () => {
      const user = await registerUser(app);
      const secondCookie = await loginAgain(user);
      const [first, second] = (await ownedIds(user.id, [user.cookie, secondCookie])).loginSessionIds;

      expect((await redis.smembers(userLoginSessionsKey(user.id))).sort()).toEqual([first, second].sort());

      await request(app.getHttpServer()).post('/api/auth/logout').set('Cookie', secondCookie).expect(204);

      expect(await redis.smembers(userLoginSessionsKey(user.id))).toEqual([first]);
    });

    it('adds a login session that is missing from the index on its next request', async () => {
      const user = await registerUser(app);
      const [id] = (await ownedIds(user.id, [user.cookie])).loginSessionIds;
      // A login session from before the index existed.
      await redis.del(userLoginSessionsKey(user.id));

      await me(user.cookie).expect(200);

      expect(await redis.smembers(userLoginSessionsKey(user.id))).toEqual([id]);
    });

    it('drops ids of expired login sessions from the index at the next login', async () => {
      const user = await registerUser(app);
      const expiredCookie = await loginAgain(user);
      const [first, expired] = (await ownedIds(user.id, [user.cookie, expiredCookie])).loginSessionIds;
      // Redis removed the expired login session by its TTL.
      await redis.del(loginSessionKey(expired ?? ''));

      const newest = (await ownedIds(user.id, [await loginAgain(user)])).loginSessionIds[0];

      expect((await redis.smembers(userLoginSessionsKey(user.id))).sort()).toEqual([first, newest].sort());
    });
  });
});
