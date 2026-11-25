import { INestApplication } from '@nestjs/common';
import { io, Socket } from 'socket.io-client';
import request from 'supertest';
import { App } from 'supertest/types';
import { SYSTEM_DESIGN_PHASE } from '../src/catalog/definitions';
import { seedTasks } from '../src/catalog/seed-tasks';
import { EvaluationService } from '../src/evaluation/evaluation.service';
import { criterionKeysOf } from '../src/evaluation/evaluator';
import { EventBus, SessionEvent } from '../src/events/event-bus';
import type { SessionStatus } from '../src/generated/prisma/client';
import { deferred, evaluatorReply, FakeLlmClient } from '../src/llm/fake-llm.client';
import type { LlmRequest } from '../src/llm/llm.client';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, FakeClock } from './test-app';
import { registerUser, TestUser } from './users';

const KEYS = SYSTEM_DESIGN_PHASE.criteria.map((criterion) => criterion.key);
const BOARD = {
  nodes: [
    { id: 'n1', type: 'service', position: { x: 0, y: 0 }, data: { text: 'Serwis skrótów' } },
    { id: 'n2', type: 'db', position: { x: 200, y: 0 }, data: { text: 'Postgres' } },
  ],
  edges: [{ id: 'e1', source: 'n1', target: 'n2', label: 'zapisuje' }],
};
const LIVE_NOTE = 'Tajna notatka na żywo, której ewaluator nie widzi.';

/**
 * Evaluation service (spec 007/R1 to R7, R9, R10) with a fake LLM and real
 * PostgreSQL. Sessions are prepared in the database as the end leaves them.
 */
describe('Evaluation (real PostgreSQL, fake LLM)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let evaluations: EvaluationService;
  const llm = new FakeLlmClient();
  const clock = new FakeClock();
  const events: { sessionId: string; event: SessionEvent }[] = [];

  beforeAll(async () => {
    app = await createTestApp(clock, { llm });
    await app.listen(0, '127.0.0.1');
    prisma = app.get(PrismaService);
    evaluations = app.get(EvaluationService);
    await seedTasks(prisma);
    app.get(EventBus).subscribe((sessionId, event) => events.push({ sessionId, event }));
  });

  afterEach(() => {
    sockets.splice(0).forEach((socket) => socket.disconnect());
    // A failed test must not leave an evaluation waiting: the app close waits for it.
    unanswered.splice(0).forEach((answer) => answer.resolve('not json'));
  });

  const unanswered: ReturnType<typeof deferred<string>>[] = [];

  /** Queues an evaluator answer that the test gives later with `resolve`. */
  function slowAnswer(): ReturnType<typeof deferred<string>> {
    const answer = deferred<string>();
    llm.reply(answer.promise);
    unanswered.push(answer);
    return answer;
  }

  afterAll(async () => {
    await app.close();
  });

  const sockets: Socket[] = [];

  async function connect(user: TestUser): Promise<Socket> {
    const socket = io(await app.getUrl(), {
      transports: ['websocket'],
      reconnection: false,
      extraHeaders: { Cookie: user.cookie },
    });
    sockets.push(socket);
    await new Promise<void>((resolve, reject) => {
      socket.once('connect', () => resolve());
      socket.once('connect_error', reject);
    });
    return socket;
  }

  function send<T>(socket: Socket, event: string, payload?: unknown): Promise<{ ok: boolean; data?: T }> {
    return (payload === undefined ? socket.emitWithAck(event) : socket.emitWithAck(event, payload)) as Promise<{
      ok: boolean;
      data?: T;
    }>;
  }

  /** Resolves with the next `event` whose payload matches `accept`. */
  function next<T>(socket: Socket, event: string, accept: (payload: T) => boolean = () => true): Promise<T> {
    return new Promise((resolve) => {
      const listener = (payload: T) => {
        if (!accept(payload)) return;
        socket.off(event, listener);
        resolve(payload);
      };
      socket.on(event, listener);
    });
  }

  /** A started session over WebSocket; `withAnswer` adds one user message and waits for the agent answer. */
  async function liveSession(withAnswer: boolean): Promise<{ user: TestUser; socket: Socket; sessionId: string }> {
    const user = await registerUser(app);
    const created = await request(app.getHttpServer())
      .post('/api/sessions')
      .set('Cookie', user.cookie)
      .send({ mode: 'SYSTEM_DESIGN', level: 'MID' })
      .expect(201);
    const sessionId = (created.body as { id: string }).id;
    const socket = await connect(user);
    await send(socket, 'session:join', { sessionId });
    const fromAgent = (message: { role: string }) => message.role === 'AGENT';
    const firstQuestion = next(socket, 'message:new', fromAgent);
    await send(socket, 'session:start');
    await firstQuestion;
    if (withAnswer) {
      const answer = next(socket, 'message:new', fromAgent);
      await send(socket, 'message:send', { text: 'Zacznę od serwisu i bazy danych.' });
      await answer;
    }
    return { user, socket, sessionId };
  }

  function getEvaluation(user: TestUser, sessionId: string) {
    return request(app.getHttpServer()).get(`/api/sessions/${sessionId}/evaluation`).set('Cookie', user.cookie);
  }

  /** The statuses published for the session, in order. */
  function statusesOf(sessionId: string): SessionStatus[] {
    return events.flatMap((item) =>
      item.sessionId === sessionId && item.event.type === 'session:status' ? [item.event.payload.status] : [],
    );
  }

  /** A session that ended with `status`: a done phase with a board, 2 messages, a released requirement and a live note. */
  async function endedSession(status: SessionStatus = 'EVALUATING'): Promise<{ user: TestUser; sessionId: string }> {
    const user = await registerUser(app);
    const response = await request(app.getHttpServer())
      .post('/api/sessions')
      .set('Cookie', user.cookie)
      .send({ mode: 'SYSTEM_DESIGN', level: 'MID', language: 'EN' })
      .expect(201);
    const sessionId = (response.body as { id: string }).id;
    const startedAt = new Date(clock.now() - 10 * 60_000);
    const endedAt = new Date(clock.now());
    const phase = await prisma.sessionPhase.update({
      where: { sessionId_order: { sessionId, order: 0 } },
      data: { status: 'DONE', startedAt, endedAt, board: BOARD, boardVersion: 3 },
    });
    await prisma.session.update({ where: { id: sessionId }, data: { status, startedAt, endedAt } });
    await prisma.message.createMany({
      data: [
        { sessionPhaseId: phase.id, role: 'AGENT', text: 'Where do you start?', createdAt: startedAt },
        { sessionPhaseId: phase.id, role: 'USER', text: 'With the link service and Postgres.', createdAt: startedAt },
      ],
    });
    const requirement = await prisma.requirement.findFirstOrThrow({ where: { sessionId } });
    await prisma.requirement.update({
      where: { id: requirement.id },
      data: { sessionPhaseId: phase.id, releasedAt: startedAt, text: 'Traffic grows 10 times in a week.' },
    });
    await prisma.observation.create({
      data: { sessionPhaseId: phase.id, criterionKey: 'scaling', sentiment: 'POSITIVE', text: LIVE_NOTE, createdAt: startedAt },
    });
    return { user, sessionId };
  }

  async function statusOf(sessionId: string): Promise<SessionStatus> {
    return (await prisma.session.findUniqueOrThrow({ where: { id: sessionId } })).status;
  }

  describe('a successful evaluation (007/A1, R5)', () => {
    it('stores the result with one score per criterion, sets COMPLETED and emits session:status', async () => {
      const { sessionId } = await endedSession();
      llm.reply(evaluatorReply(KEYS, [4, 3, 5]));

      await evaluations.evaluate(sessionId);

      expect(await statusOf(sessionId)).toBe('COMPLETED');
      expect(statusesOf(sessionId)).toEqual(['COMPLETED']);
      const evaluation = await prisma.evaluation.findUniqueOrThrow({
        where: { sessionId },
        include: { criterionScores: { orderBy: { order: 'asc' } } },
      });
      expect(evaluation).toMatchObject({
        overallScore: 75,
        strengths: ['Strength 1.', 'Strength 2.', 'Strength 3.'],
        improvements: ['Improvement 1.', 'Improvement 2.', 'Improvement 3.'],
        createdAt: new Date(clock.now()),
      });
      expect(
        evaluation.criterionScores.map(({ phaseKey, criterionKey, criterionName, score, justification }) => ({
          phaseKey,
          criterionKey,
          criterionName,
          score,
          justification,
        })),
      ).toEqual([
        {
          phaseKey: 'system_design',
          criterionKey: 'components_responsibilities',
          criterionName: 'Komponenty i odpowiedzialności',
          score: 4,
          justification: 'Justification of components_responsibilities.',
        },
        {
          phaseKey: 'system_design',
          criterionKey: 'scaling',
          criterionName: 'Skalowanie',
          score: 3,
          justification: 'Justification of scaling.',
        },
        {
          phaseKey: 'system_design',
          criterionKey: 'requirement_reaction',
          criterionName: 'Reakcja na nowe wymagania',
          score: 5,
          justification: 'Justification of requirement_reaction.',
        },
      ]);
    });
  });

  describe('the evaluator context (007/A2, R2)', () => {
    it('has the criteria, the conversation, the board text and the released requirement, and no live notes', async () => {
      const { sessionId } = await endedSession();
      const before = llm.requests.length;

      await evaluations.evaluate(sessionId);

      expect(llm.requests.length - before).toBe(1);
      const sent = llm.requests.at(-1);
      expect(sent).toMatchObject({ purpose: 'evaluator', language: 'EN' });
      const context = sent?.messages.map((message) => message.content).join('\n') ?? '';
      expect(context).toContain('- scaling: Skalowanie');
      expect(context).toContain('Candidate: With the link service and Postgres.');
      expect(context).toContain('"Serwis skrótów" -> "Postgres" (zapisuje)');
      expect(context).toContain('- Traffic grows 10 times in a week.');
      expect(context).toContain('only in English');
      expect(context).not.toContain(LIVE_NOTE);
    });
  });

  describe('a Product Decomposition session that ran 3 phases (007/R2)', () => {
    const boards = {
      product_sense: {
        nodes: [{ id: 'p1', type: 'user', position: { x: 0, y: 0 }, data: { text: 'Kierowca dostawczaka' } }],
        edges: [],
      },
      ui: {
        nodes: [
          {
            id: 'u1',
            type: 'screen',
            position: { x: 0, y: 0 },
            data: { title: 'Mapa tras', blocks: [{ kind: 'button', text: 'Start trasy' }] },
          },
        ],
        edges: [],
      },
      system_design: BOARD,
    };

    it('sends the criteria of all 3 phases (8 criteria) and the boards of all phases, and stores 8 scores', async () => {
      const user = await registerUser(app);
      const created = await request(app.getHttpServer())
        .post('/api/sessions')
        .set('Cookie', user.cookie)
        .send({ mode: 'PRODUCT_DECOMPOSITION', level: 'MID', language: 'EN' })
        .expect(201);
      const sessionId = (created.body as { id: string }).id;
      const startedAt = new Date(clock.now() - 40 * 60_000);
      const endedAt = new Date(clock.now());
      for (const phase of await prisma.sessionPhase.findMany({ where: { sessionId } })) {
        await prisma.sessionPhase.update({
          where: { id: phase.id },
          data: { status: 'DONE', startedAt, endedAt, board: boards[phase.phaseKey as keyof typeof boards], boardVersion: 1 },
        });
      }
      await prisma.session.update({ where: { id: sessionId }, data: { status: 'EVALUATING', startedAt, endedAt } });
      const before = llm.requests.length;

      await evaluations.evaluate(sessionId);

      expect(llm.requests.length - before).toBe(1);
      const sent = llm.requests.at(-1)!;
      expect(criterionKeysOf(sent)).toEqual([
        'user_understanding',
        'problem_definition',
        'success_metrics',
        'flow_completeness',
        'interface_simplicity',
        'components_responsibilities',
        'scaling',
        'requirement_reaction',
      ]);
      const context = sent.messages.map((message) => message.content).join('\n');
      expect(context).toContain('- user: "Kierowca dostawczaka"');
      expect(context).toContain('- "Mapa tras": button "Start trasy"');
      expect(context).toContain('"Serwis skrótów" -> "Postgres" (zapisuje)');
      expect(context).toContain('- flow_completeness: Kompletność przepływu');
      expect(await statusOf(sessionId)).toBe('COMPLETED');
      expect(await prisma.criterionScore.count({ where: { evaluation: { sessionId } } })).toBe(8);
    });
  });

  describe('invalid answers (007/A4, R3, R6)', () => {
    it('retries one invalid answer and then stores the valid one', async () => {
      const { sessionId } = await endedSession();
      const before = llm.requests.length;
      llm.reply(evaluatorReply(KEYS.slice(0, 2), [4, 4]), evaluatorReply(KEYS, [2, 2, 2]));

      await evaluations.evaluate(sessionId);

      expect(llm.requests.length - before).toBe(2);
      expect(await statusOf(sessionId)).toBe('COMPLETED');
      expect((await prisma.evaluation.findUniqueOrThrow({ where: { sessionId } })).overallScore).toBe(25);
    });

    it('sets EVALUATION_FAILED and emits session:status after two invalid answers; conversation and board stay', async () => {
      const { sessionId } = await endedSession();
      const before = llm.requests.length;
      llm.reply('not json', evaluatorReply(KEYS, [4, 4, 4], { strengths: ['only one'] }));

      await evaluations.evaluate(sessionId);

      expect(llm.requests.length - before).toBe(2);
      expect(await statusOf(sessionId)).toBe('EVALUATION_FAILED');
      expect(statusesOf(sessionId)).toEqual(['EVALUATION_FAILED']);
      expect(await prisma.evaluation.findUnique({ where: { sessionId } })).toBeNull();
      expect(await prisma.message.count({ where: { sessionPhase: { sessionId } } })).toBe(2);
      const phase = await prisma.sessionPhase.findFirstOrThrow({ where: { sessionId } });
      expect(phase.board).toEqual(BOARD);
    });

    it('sets EVALUATION_FAILED and emits session:status after an unexpected error, for example an unknown phase', async () => {
      const { sessionId } = await endedSession();
      await prisma.sessionPhase.updateMany({ where: { sessionId }, data: { phaseKey: 'removed_phase' } });
      const before = llm.requests.length;

      await evaluations.evaluate(sessionId);

      expect(llm.requests.length).toBe(before);
      expect(await statusOf(sessionId)).toBe('EVALUATION_FAILED');
      expect(statusesOf(sessionId)).toEqual(['EVALUATION_FAILED']);
    });

    it('counts a failed call (an error of the API) as an invalid answer', async () => {
      const { sessionId } = await endedSession();
      llm.reply(new Error('OpenAI answered HTTP 500'), new Error('OpenAI answered HTTP 500'));

      await evaluations.evaluate(sessionId);

      expect(await statusOf(sessionId)).toBe('EVALUATION_FAILED');
    });
  });

  describe('sessions that are not evaluated (007/A7, R9)', () => {
    it.each(['ABANDONED', 'IN_PROGRESS', 'COMPLETED'] as const)('makes no evaluator call for a %s session', async (status) => {
      const { sessionId } = await endedSession(status);
      const before = llm.requests.length;

      await evaluations.evaluate(sessionId);

      expect(llm.requests.length).toBe(before);
      expect(await statusOf(sessionId)).toBe(status);
      expect(statusesOf(sessionId)).toEqual([]);
    });

    it('discards the result when the account was deleted during the evaluation (spec 007, "Edge cases")', async () => {
      const { user, sessionId } = await endedSession();
      const answer = slowAnswer();
      const before = llm.requests.length;

      const running = evaluations.evaluate(sessionId);
      await until(() => llm.requests.length > before);
      await prisma.user.delete({ where: { id: user.id } });
      answer.resolve(evaluatorReply(KEYS, [4, 4, 4]));
      await running;

      expect(await prisma.evaluation.count({ where: { sessionId } })).toBe(0);
      expect(statusesOf(sessionId)).toEqual([]);
    });
  });

  describe('restart (007/A8, R10)', () => {
    it('evaluates a session left in EVALUATING when the API starts', async () => {
      const { sessionId } = await endedSession();
      // Other suites may have left sessions in EVALUATING too: every evaluation of this instance gets 5s.
      const restartedLlm = new FakeLlmClient((request) =>
        evaluatorReply(criterionKeysOf(request), criterionKeysOf(request).map(() => 5)),
      );

      const restarted = await createTestApp(new FakeClock(), { llm: restartedLlm });
      try {
        await untilAsync(async () => (await statusOf(sessionId)) === 'COMPLETED');
      } finally {
        await restarted.close();
      }

      expect(await statusOf(sessionId)).toBe('COMPLETED');
      expect((await prisma.evaluation.findUniqueOrThrow({ where: { sessionId } })).overallScore).toBe(100);
    });
  });

  describe('shutdown (007/R10)', () => {
    it('stops a running evaluation when the app closes; the session stays EVALUATING for the next start', async () => {
      const otherLlm = new SignalRecordingLlm((request) =>
        evaluatorReply(criterionKeysOf(request), criterionKeysOf(request).map(() => 4)),
      );
      const other = await createTestApp(new FakeClock(), { llm: otherLlm });
      const answer = deferred<string>();
      let closing: Promise<void> | undefined;
      try {
        // The evaluations this instance started again at start are done first.
        await untilAsync(async () => (await prisma.session.count({ where: { status: 'EVALUATING' } })) === 0);
        const { sessionId } = await endedSession();
        otherLlm.reply(answer.promise);
        const before = otherLlm.requests.length;
        other.get(EvaluationService).start(sessionId);
        await until(() => otherLlm.requests.length > before);

        closing = other.close();
        // The model answers only after the shutdown aborted the call.
        await until(() => otherLlm.signals.at(-1)?.aborted === true);
        answer.resolve(evaluatorReply(KEYS, [5, 5, 5]));
        await closing;

        expect(await statusOf(sessionId)).toBe('EVALUATING');
        expect(await prisma.evaluation.count({ where: { sessionId } })).toBe(0);
        // This suite's instance finishes it, as the next start of the API would.
        await evaluations.evaluate(sessionId);
        expect(await statusOf(sessionId)).toBe('COMPLETED');
      } finally {
        answer.resolve('not json');
        await (closing ?? other.close());
      }
    });
  });

  describe('start (007/R1)', () => {
    it('returns at once and evaluates in the background', async () => {
      const { sessionId } = await endedSession();
      const answer = slowAnswer();
      const before = llm.requests.length;

      evaluations.start(sessionId);

      expect(await statusOf(sessionId)).toBe('EVALUATING');
      await until(() => llm.requests.length > before);
      answer.resolve(evaluatorReply(KEYS, [3, 3, 3]));
      await until(() => statusesOf(sessionId).length > 0);
      expect(statusesOf(sessionId)).toEqual(['COMPLETED']);
    });
  });

  describe('the end over WebSocket (007/A1, A7)', () => {
    it('acknowledges EVALUATING at once, then emits session:status COMPLETED with the stored result', async () => {
      const { user, socket, sessionId } = await liveSession(true);
      const answer = slowAnswer();
      const before = llm.requests.length;
      const statuses: string[] = [];
      socket.on('session:status', ({ status }: { status: string }) => statuses.push(status));
      const completed = next<{ status: string }>(socket, 'session:status', ({ status }) => status === 'COMPLETED');

      const ack = await send<{ status: string }>(socket, 'session:end');

      // The evaluator call has not answered yet: the end did not wait for it.
      expect(ack.data?.status).toBe('EVALUATING');
      await until(() => llm.requests.length > before);
      expect(llm.requests.at(-1)?.purpose).toBe('evaluator');
      expect(await statusOf(sessionId)).toBe('EVALUATING');
      await getEvaluation(user, sessionId).expect(404);

      answer.resolve(evaluatorReply(KEYS, [4, 4, 3]));

      expect(await completed).toEqual({ status: 'COMPLETED' });
      expect(statuses).toEqual(['EVALUATING', 'COMPLETED']);
      expect((await getEvaluation(user, sessionId).expect(200)).body).toMatchObject({ overallScore: 67 });
    });

    it('makes no evaluator call when the session ends ABANDONED', async () => {
      const { socket, sessionId } = await liveSession(false);
      const before = llm.requests.length;

      const ack = await send<{ status: string }>(socket, 'session:end');
      // One more round trip: an evaluation started by the end would have called the LLM by now.
      await send(socket, 'session:join', { sessionId });

      expect(ack.data?.status).toBe('ABANDONED');
      expect(llm.requests.length).toBe(before);
      expect(await statusOf(sessionId)).toBe('ABANDONED');
    });
  });

  describe('GET /api/sessions/:id/evaluation (007/A5, R7)', () => {
    it('returns the result of an own COMPLETED session, criteria grouped by phase', async () => {
      const { user, sessionId } = await endedSession();
      llm.reply(evaluatorReply(KEYS, [4, 3, 5], { strengths: ['S1', 'S2', 'S3'], improvements: ['I1', 'I2', 'I3'] }));
      await evaluations.evaluate(sessionId);

      const response = await getEvaluation(user, sessionId).expect(200);

      expect(response.body).toEqual({
        sessionId,
        overallScore: 75,
        strengths: ['S1', 'S2', 'S3'],
        improvements: ['I1', 'I2', 'I3'],
        createdAt: new Date(clock.now()).toISOString(),
        phases: [
          {
            key: 'system_design',
            name: 'Projekt systemu',
            criteria: [
              {
                key: 'components_responsibilities',
                name: 'Komponenty i odpowiedzialności',
                score: 4,
                justification: 'Justification of components_responsibilities.',
              },
              { key: 'scaling', name: 'Skalowanie', score: 3, justification: 'Justification of scaling.' },
              {
                key: 'requirement_reaction',
                name: 'Reakcja na nowe wymagania',
                score: 5,
                justification: 'Justification of requirement_reaction.',
              },
            ],
          },
        ],
      });
    });

    it('returns 404 for the COMPLETED session of another user', async () => {
      const { sessionId } = await endedSession();
      await evaluations.evaluate(sessionId);
      const other = await registerUser(app);

      const response = await getEvaluation(other, sessionId).expect(404);

      expect(response.body).toEqual({ statusCode: 404, error: 'Not Found', message: 'Evaluation not found' });
    });

    it.each(['EVALUATING', 'EVALUATION_FAILED', 'ABANDONED'] as const)('returns 404 for an own %s session', async (status) => {
      const { user, sessionId } = await endedSession(status);

      await getEvaluation(user, sessionId).expect(404);
    });

    it('returns 404 for an unknown session and 401 without login', async () => {
      const user = await registerUser(app);
      await getEvaluation(user, '00000000-0000-0000-0000-000000000000').expect(404);
      await request(app.getHttpServer()).get('/api/sessions/00000000-0000-0000-0000-000000000000/evaluation').expect(401);
    });
  });

  describe('POST /api/sessions/:id/evaluation, the retry (007/A6, R8)', () => {
    function retry(user: TestUser, sessionId: string) {
      return request(app.getHttpServer()).post(`/api/sessions/${sessionId}/evaluation`).set('Cookie', user.cookie);
    }

    /** An ended session whose evaluation failed twice, as R6 leaves it. */
    async function failedSession(): Promise<{ user: TestUser; sessionId: string }> {
      const ended = await endedSession();
      llm.reply('not json', 'not json');
      await evaluations.evaluate(ended.sessionId);
      expect(await statusOf(ended.sessionId)).toBe('EVALUATION_FAILED');
      return ended;
    }

    it('returns 202 for an own EVALUATION_FAILED session and leads to COMPLETED with the result (007/A6)', async () => {
      const { user, sessionId } = await failedSession();
      llm.reply(evaluatorReply(KEYS, [4, 4, 4]));

      await retry(user, sessionId).expect(202);

      await until(() => statusesOf(sessionId).length === 3);
      expect(statusesOf(sessionId)).toEqual(['EVALUATION_FAILED', 'EVALUATING', 'COMPLETED']);
      expect(await statusOf(sessionId)).toBe('COMPLETED');
      const result = await getEvaluation(user, sessionId).expect(200);
      expect((result.body as { overallScore: number }).overallScore).toBe(75);
    });

    it('keeps the conversation, the board and the requirement of the session (007/US3)', async () => {
      const { user, sessionId } = await failedSession();

      await retry(user, sessionId).expect(202);
      await until(() => statusesOf(sessionId).includes('COMPLETED'));

      const details = await request(app.getHttpServer()).get(`/api/sessions/${sessionId}`).set('Cookie', user.cookie).expect(200);
      const body = details.body as { messages: unknown[]; requirements: unknown[]; phases: { board: unknown }[] };
      expect(body.messages).toHaveLength(2);
      expect(body.requirements).toHaveLength(1);
      expect(body.phases[0]?.board).toEqual(BOARD);
    });

    it('shows the new result in the progress of the user, also after a cached read (spec 008/R5)', async () => {
      const { user, sessionId } = await failedSession();
      const progress = () => request(app.getHttpServer()).get('/api/progress').set('Cookie', user.cookie).expect(200);
      expect((await progress()).body).toMatchObject({ sessions: 0 });

      await retry(user, sessionId).expect(202);
      await until(() => statusesOf(sessionId).includes('COMPLETED'));

      expect((await progress()).body).toMatchObject({ sessions: 1, averageScore: 75 });
    });

    it.each(['COMPLETED', 'EVALUATING', 'IN_PROGRESS', 'CREATED', 'ABANDONED'] as const)(
      'returns 409 for an own %s session, changes nothing and calls no evaluator (007/A6)',
      async (status) => {
        const { user, sessionId } = await endedSession(status);
        const before = llm.requests.length;

        const response = await retry(user, sessionId).expect(409);

        expect(response.body).toEqual({ statusCode: 409, error: 'Conflict', message: 'Only a failed evaluation can be retried' });
        expect(await statusOf(sessionId)).toBe(status);
        expect(statusesOf(sessionId)).toEqual([]);
        expect(llm.requests.length).toBe(before);
      },
    );

    it('returns 404 for the EVALUATION_FAILED session of another user and changes nothing', async () => {
      const { sessionId } = await failedSession();
      const other = await registerUser(app);

      const response = await retry(other, sessionId).expect(404);

      expect(response.body).toEqual({ statusCode: 404, error: 'Not Found', message: 'Session not found' });
      expect(await statusOf(sessionId)).toBe('EVALUATION_FAILED');
    });

    it('returns 404 for an unknown session and 401 without login', async () => {
      const user = await registerUser(app);
      await retry(user, '00000000-0000-0000-0000-000000000000').expect(404);
      await request(app.getHttpServer()).post('/api/sessions/00000000-0000-0000-0000-000000000000/evaluation').expect(401);
    });

    it('runs one evaluation for two retries at the same time (a double click or two tabs)', async () => {
      const { user, sessionId } = await failedSession();
      const answer = slowAnswer();
      const before = llm.requests.length;

      const codes = (await Promise.all([retry(user, sessionId), retry(user, sessionId)])).map((response) => response.status);

      expect(codes.sort()).toEqual([202, 409]);
      await until(() => llm.requests.length > before);
      answer.resolve(evaluatorReply(KEYS, [5, 5, 5]));
      await until(() => statusesOf(sessionId).includes('COMPLETED'));
      expect(llm.requests.length).toBe(before + 1);
      expect(statusesOf(sessionId)).toEqual(['EVALUATION_FAILED', 'EVALUATING', 'COMPLETED']);
    });

    it('sets EVALUATION_FAILED again when the retry fails twice; another retry is possible', async () => {
      const { user, sessionId } = await failedSession();
      llm.reply('not json', 'not json');

      await retry(user, sessionId).expect(202);
      await until(() => statusesOf(sessionId).length === 3);

      expect(statusesOf(sessionId)).toEqual(['EVALUATION_FAILED', 'EVALUATING', 'EVALUATION_FAILED']);
      llm.reply(evaluatorReply(KEYS, [3, 3, 3]));
      await retry(user, sessionId).expect(202);
      await until(() => statusesOf(sessionId).includes('COMPLETED'));
      expect(await statusOf(sessionId)).toBe('COMPLETED');
    });
  });
});

/** The fake LLM, plus the abort signal of each call. */
class SignalRecordingLlm extends FakeLlmClient {
  readonly signals: (AbortSignal | undefined)[] = [];

  override complete(request: LlmRequest, signal?: AbortSignal): Promise<string> {
    this.signals.push(signal);
    return super.complete(request);
  }
}

/** Waits until `condition` holds, one event loop turn at a time. Fails after 5 seconds of real time. */
async function until(condition: () => boolean): Promise<void> {
  const giveUpAt = Date.now() + 5_000;
  while (!condition()) {
    if (Date.now() > giveUpAt) throw new Error('The condition did not hold');
    await new Promise((resolve) => setImmediate(resolve));
  }
}

/** Waits until the async `condition` holds. Fails after 5 seconds of real time. */
async function untilAsync(condition: () => Promise<boolean>): Promise<void> {
  const giveUpAt = Date.now() + 5_000;
  while (!(await condition())) {
    if (Date.now() > giveUpAt) throw new Error('The condition did not hold');
    await new Promise((resolve) => setImmediate(resolve));
  }
}
