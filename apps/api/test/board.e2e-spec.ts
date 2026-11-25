import { INestApplication } from '@nestjs/common';
import { Redis } from 'ioredis';
import { io, Socket } from 'socket.io-client';
import request from 'supertest';
import { App } from 'supertest/types';
import { seedTasks } from '../src/catalog/seed-tasks';
import { FakeLlmClient, interviewerReply } from '../src/llm/fake-llm.client';
import { PrismaService } from '../src/prisma/prisma.service';
import { REDIS } from '../src/redis/redis.module';
import { SessionStateStore } from '../src/sessions/session-state.store';
import { createTestApp, FakeClock } from './test-app';
import { registerUser } from './users';

interface Ack<T = unknown> {
  ok: boolean;
  data?: T;
  error?: { code: string; message: string };
}

interface BoardNode {
  id: string;
  type: string;
  position: { x: number; y: number };
  data: { text: string };
}

interface BoardEdge {
  id: string;
  source: string;
  target: string;
  label?: string;
}

interface Board {
  nodes: BoardNode[];
  edges: BoardEdge[];
}

interface StateData {
  phases: { id: string; board: Board; boardVersion: number }[];
}

interface MessageEvent {
  role: 'USER' | 'AGENT';
  text: string;
}

function node(id: string, type: string, text: string, x = 0): BoardNode {
  return { id, type, position: { x, y: 0 }, data: { text } };
}

const board: Board = {
  nodes: [
    node('n1', 'client', 'Aplikacja mobilna'),
    node('n2', 'service', 'API', 200),
    node('n3', 'db', 'PostgreSQL', 400),
    node('n4', 'cache', 'Redis', 600),
    node('n5', 'queue', 'Kolejka zadań', 800),
  ],
  edges: [
    { id: 'e1', source: 'n1', target: 'n2', label: 'HTTPS' },
    { id: 'e2', source: 'n2', target: 'n3' },
  ],
};

describe('Board over WebSocket (spec 004, real PostgreSQL and Redis)', () => {
  let app: INestApplication<App>;
  let url: string;
  let prisma: PrismaService;
  let redis: Redis;
  const clock = new FakeClock();
  const llm = new FakeLlmClient();
  const sockets: Socket[] = [];

  beforeAll(async () => {
    app = await createTestApp(clock, { llm });
    await app.listen(0, '127.0.0.1');
    url = await app.getUrl();
    prisma = app.get(PrismaService);
    redis = app.get<Redis>(REDIS);
    await seedTasks(prisma);
  });

  afterEach(async () => {
    sockets.splice(0).forEach((socket) => socket.disconnect());
    // Pending board turns and saves of this test run now, not in the next test.
    clock.advance(60_000);
    await clock.settle();
  });

  afterAll(async () => {
    await app.close();
  });

  function send<T = unknown>(socket: Socket, event: string, payload?: unknown): Promise<Ack<T>> {
    return payload === undefined
      ? (socket.emitWithAck(event) as Promise<Ack<T>>)
      : (socket.emitWithAck(event, payload) as Promise<Ack<T>>);
  }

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

  /** A joined session. Started unless `start` is false. */
  async function session(start = true): Promise<{ socket: Socket; sessionId: string; phaseId: string }> {
    const user = await registerUser(app);
    const response = await request(app.getHttpServer())
      .post('/api/sessions')
      .set('Cookie', user.cookie)
      .send({ mode: 'SYSTEM_DESIGN', level: 'MID' })
      .expect(201);
    const sessionId = (response.body as { id: string }).id;
    const socket = io(url, { transports: ['websocket'], reconnection: false, extraHeaders: { Cookie: user.cookie } });
    sockets.push(socket);
    await new Promise<void>((resolve, reject) => {
      socket.once('connect', () => resolve());
      socket.once('connect_error', reject);
    });
    const joined = await send<StateData>(socket, 'session:join', { sessionId });
    const phaseId = joined.data?.phases[0]?.id ?? '';
    if (start) {
      const firstQuestion = next<MessageEvent>(socket, 'message:new', (message) => message.role === 'AGENT');
      await send(socket, 'session:start');
      await firstQuestion;
    }
    return { socket, sessionId, phaseId };
  }

  async function joinedBoard(socket: Socket, sessionId: string): Promise<{ board: Board; boardVersion: number }> {
    const ack = await send<StateData>(socket, 'session:join', { sessionId });
    const phase = ack.data?.phases[0];
    return { board: phase?.board ?? { nodes: [], edges: [] }, boardVersion: phase?.boardVersion ?? -1 };
  }

  function storedPhase(phaseId: string) {
    return prisma.sessionPhase.findUniqueOrThrow({ where: { id: phaseId } });
  }

  it('A1: acknowledges a valid version 1 of the current palette, and session:join returns it', async () => {
    const { socket, sessionId, phaseId } = await session();

    const ack = await send(socket, 'board:update', { phaseId, version: 1, ...board });

    expect(ack).toEqual({ ok: true, data: { phaseId, version: 1 } });
    expect(await joinedBoard(socket, sessionId)).toEqual({ board, boardVersion: 1 });
  });

  it('A2: gives STALE_BOARD_VERSION for the same version twice and for a skipped version', async () => {
    const { socket, sessionId, phaseId } = await session();
    await send(socket, 'board:update', { phaseId, version: 1, ...board });

    const again = await send(socket, 'board:update', { phaseId, version: 1, nodes: [], edges: [] });
    const skipped = await send(socket, 'board:update', { phaseId, version: 3, nodes: [], edges: [] });

    expect(again.error?.code).toBe('STALE_BOARD_VERSION');
    expect(skipped.error?.code).toBe('STALE_BOARD_VERSION');
    expect(await joinedBoard(socket, sessionId)).toEqual({ board, boardVersion: 1 });
  });

  it('accepts the next version after the current one', async () => {
    const { socket, sessionId, phaseId } = await session();
    await send(socket, 'board:update', { phaseId, version: 1, ...board });
    const smaller: Board = { nodes: [node('n2', 'service', 'API')], edges: [] };

    const ack = await send(socket, 'board:update', { phaseId, version: 2, ...smaller });

    expect(ack.ok).toBe(true);
    expect(await joinedBoard(socket, sessionId)).toEqual({ board: smaller, boardVersion: 2 });
  });

  describe('A3: VALIDATION_FAILED, and the board does not change', () => {
    const many = Array.from({ length: 101 }, (_value, index) => node(`n${index}`, 'service', `S${index}`));
    const pair = [node('n1', 'service', 'A'), node('n2', 'db', 'B')];
    const edges = Array.from({ length: 201 }, (_value, index): BoardEdge => ({ id: `e${index}`, source: 'n1', target: 'n2' }));
    const cases: [string, Board][] = [
      ['a node type of another phase', { nodes: [node('n1', 'metric', 'DAU')], edges: [] }],
      [
        'an edge to a missing node',
        { nodes: [node('n1', 'service', 'API')], edges: [{ id: 'e1', source: 'n1', target: 'missing' }] },
      ],
      ['101 nodes', { nodes: many, edges: [] }],
      ['201 edges', { nodes: pair, edges }],
      ['a text of 201 characters', { nodes: [node('n1', 'service', 'x'.repeat(201))], edges: [] }],
      [
        'an unknown node field',
        { nodes: [{ ...node('n1', 'service', 'API'), selected: true } as BoardNode], edges: [] },
      ],
      [
        'a label of 201 characters',
        {
          nodes: [node('n1', 'service', 'A'), node('n2', 'db', 'B')],
          edges: [{ id: 'e1', source: 'n1', target: 'n2', label: 'x'.repeat(201) }],
        },
      ],
    ];

    it.each(cases)('for %s', async (_name, invalid) => {
      const { socket, sessionId, phaseId } = await session();
      await send(socket, 'board:update', { phaseId, version: 1, ...board });

      const ack = await send(socket, 'board:update', { phaseId, version: 2, ...invalid });

      expect(ack.error?.code).toBe('VALIDATION_FAILED');
      expect(await joinedBoard(socket, sessionId)).toEqual({ board, boardVersion: 1 });
    });

    it('accepts 100 nodes', async () => {
      const { socket, phaseId } = await session();

      const ack = await send(socket, 'board:update', { phaseId, version: 1, nodes: many.slice(0, 100), edges: [] });

      expect(ack.ok).toBe(true);
    });

    it('accepts 200 edges', async () => {
      const { socket, sessionId, phaseId } = await session();

      const ack = await send(socket, 'board:update', { phaseId, version: 1, nodes: pair, edges: edges.slice(0, 200) });

      expect(ack.ok).toBe(true);
      expect((await joinedBoard(socket, sessionId)).board.edges).toHaveLength(200);
    });

    it.each([
      ['no payload', undefined],
      ['no version', { phaseId: 'p', nodes: [], edges: [] }],
      ['version 0', { phaseId: 'p', version: 0, nodes: [], edges: [] }],
      ['an unknown field', { phaseId: 'p', version: 1, nodes: [], edges: [], extra: 1 }],
      ['a node without position', { phaseId: 'p', version: 1, nodes: [{ id: 'n1', type: 'db', data: { text: 'A' } }], edges: [] }],
    ])('for %s', async (_name, payload) => {
      const { socket } = await session();

      const ack = await send(socket, 'board:update', payload);

      expect(ack.error?.code).toBe('VALIDATION_FAILED');
    });
  });

  describe('A4: INVALID_STATE', () => {
    it('for a phase that is not current', async () => {
      const { socket, sessionId, phaseId } = await session();
      const later = await prisma.sessionPhase.create({
        data: { sessionId, order: 1, phaseKey: 'system_design', status: 'ACTIVE' },
      });
      await prisma.sessionPhase.update({ where: { id: phaseId }, data: { status: 'DONE' } });
      const states = app.get(SessionStateStore);
      const live = await states.get(sessionId);
      if (!live) throw new Error('No live state');
      await states.save({ ...live, currentPhaseId: later.id, currentPhaseOrder: 1 });

      const ack = await send(socket, 'board:update', { phaseId, version: 1, ...board });

      expect(ack.error?.code).toBe('INVALID_STATE');
    });

    it('for a session that ended', async () => {
      const { socket, sessionId, phaseId } = await session();
      await prisma.session.update({ where: { id: sessionId }, data: { status: 'EVALUATING' } });

      const ack = await send(socket, 'board:update', { phaseId, version: 1, ...board });

      expect(ack.error?.code).toBe('INVALID_STATE');
    });

    it('for a session that has not started', async () => {
      const { socket, phaseId } = await session(false);

      const ack = await send(socket, 'board:update', { phaseId, version: 1, ...board });

      expect(ack.error?.code).toBe('INVALID_STATE');
    });

    it('before session:join', async () => {
      const user = await registerUser(app);
      const socket = io(url, { transports: ['websocket'], reconnection: false, extraHeaders: { Cookie: user.cookie } });
      sockets.push(socket);
      await new Promise<void>((resolve) => socket.once('connect', () => resolve()));

      const ack = await send(socket, 'board:update', { phaseId: 'p', version: 1, ...board });

      expect(ack.error?.code).toBe('INVALID_STATE');
    });
  });

  it('A5: a changed board is in PostgreSQL 30 seconds after the change, not before', async () => {
    const { socket, phaseId } = await session();
    await send(socket, 'board:update', { phaseId, version: 1, ...board });

    clock.advance(29_999);
    await clock.settle();
    expect((await storedPhase(phaseId)).boardVersion).toBe(0);

    clock.advance(1);
    await clock.settle();
    const stored = await storedPhase(phaseId);
    expect(stored.boardVersion).toBe(1);
    expect(stored.board).toEqual(board);
  });

  it('A5: saves the newest version when the board changed again within the 30 seconds', async () => {
    const { socket, phaseId } = await session();
    await send(socket, 'board:update', { phaseId, version: 1, ...board });
    clock.advance(20_000);
    const changed: Board = { ...board, nodes: board.nodes.map((item) => ({ ...item, position: { x: 1, y: 1 } })) };
    await send(socket, 'board:update', { phaseId, version: 2, ...changed });

    clock.advance(10_000);
    await clock.settle();

    const stored = await storedPhase(phaseId);
    expect(stored.boardVersion).toBe(2);
    expect(stored.board).toEqual(changed);
  });

  it('A6: without the Redis live state, session:join returns the board from PostgreSQL, and the next version works', async () => {
    const { socket, sessionId, phaseId } = await session();
    await send(socket, 'board:update', { phaseId, version: 1, ...board });
    clock.advance(30_000);
    await clock.settle();

    await redis.del(`live-session:${sessionId}`, `live-board:${sessionId}`);

    expect(await joinedBoard(socket, sessionId)).toEqual({ board, boardVersion: 1 });
    const ack = await send(socket, 'board:update', { phaseId, version: 2, nodes: [], edges: [] });
    expect(ack.ok).toBe(true);
    const stale = await send(socket, 'board:update', { phaseId, version: 2, nodes: [], edges: [] });
    expect(stale.error?.code).toBe('STALE_BOARD_VERSION');
  });

  it('005/R7, R8: a board change makes an agent turn 10 seconds later, with the board as text in the context', async () => {
    const { socket, phaseId } = await session();
    const callsBefore = llm.requests.length;
    await send(socket, 'board:update', { phaseId, version: 1, ...board });
    llm.reply(interviewerReply('Po co jest kolejka zadań?'));
    const answer = next<MessageEvent>(socket, 'message:new', (message) => message.role === 'AGENT');

    clock.advance(9_999);
    await clock.settle();
    expect(llm.requests.length).toBe(callsBefore);
    clock.advance(1);
    await clock.settle();

    expect((await answer).text).toBe('Po co jest kolejka zadań?');
    expect(llm.requests.length).toBe(callsBefore + 1);
    const context = llm.requests.at(-1)?.messages.at(-1)?.content ?? '';
    expect(context).toContain('- service: "API"');
    expect(context).toContain('- "Aplikacja mobilna" -> "API" (HTTPS)');
    expect(context).toContain('Unconnected elements: "Redis", "Kolejka zadań"');
    expect(context).toContain('- added queue "Kolejka zadań"');
  });

  it('a move only makes no agent turn', async () => {
    const { socket, phaseId } = await session();
    await send(socket, 'board:update', { phaseId, version: 1, ...board });
    clock.advance(10_000);
    await clock.settle();
    // Sessions of earlier tests may take silence turns meanwhile: count only the turns of this session.
    let turns = 0;
    socket.on('agent:thinking', (payload: { active: boolean }) => {
      if (payload.active) turns += 1;
    });
    const moved: Board = { ...board, nodes: board.nodes.map((item) => ({ ...item, position: { x: 5, y: 5 } })) };

    await send(socket, 'board:update', { phaseId, version: 2, ...moved });
    clock.advance(30_000);
    await clock.settle();

    expect(turns).toBe(0);
  });

  it('A7: full agent turns leave the board version unchanged', async () => {
    const { socket, sessionId, phaseId } = await session();
    await send(socket, 'board:update', { phaseId, version: 1, ...board });
    clock.advance(30_000);
    await clock.settle();
    const answer = next<MessageEvent>(socket, 'message:new', (message) => message.role === 'AGENT');

    await send(socket, 'message:send', { text: 'Dodałem kolejkę.' });
    await answer;
    clock.advance(30_000);
    await clock.settle();

    expect(await joinedBoard(socket, sessionId)).toEqual({ board, boardVersion: 1 });
    expect((await storedPhase(phaseId)).boardVersion).toBe(1);
  });
});
