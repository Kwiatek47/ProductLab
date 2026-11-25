import { INestApplication } from '@nestjs/common';
import { io, Socket } from 'socket.io-client';
import request from 'supertest';
import { App } from 'supertest/types';
import { seedTasks } from '../src/catalog/seed-tasks';
import { FakeLlmClient, interviewerReply } from '../src/llm/fake-llm.client';
import { PrismaService } from '../src/prisma/prisma.service';
import { SessionsService } from '../src/sessions/sessions.service';
import { createTestApp, FakeClock, FixedRandom } from './test-app';
import { registerUser } from './users';

interface Ack<T = unknown> {
  ok: boolean;
  data?: T;
  error?: { code: string; message: string };
}

interface MessageEvent {
  id: string;
  role: 'USER' | 'AGENT';
  text: string;
}

interface RequirementEvent {
  id: string;
  text: string;
  phaseId: string;
  releasedAt: string;
}

interface ObservationEvent {
  id: string;
  phaseId: string;
  criterion: string;
  criterionName: string;
  sentiment: 'POSITIVE' | 'NEGATIVE';
  text: string;
  createdAt: string;
}

interface StateData {
  phases: { id: string }[];
  requirements: RequirementEvent[];
  observations: ObservationEvent[];
}

const minute = 60_000;

describe('Planned requirements and live notes over WebSocket (real PostgreSQL and Redis, fake LLM)', () => {
  let app: INestApplication<App>;
  let url: string;
  let prisma: PrismaService;
  const clock = new FakeClock();
  const llm = new FakeLlmClient();
  // 0.9: every new session gets 2 planned requirements (spec 003/R4).
  const random = new FixedRandom(0.9);
  const sockets: Socket[] = [];

  beforeAll(async () => {
    app = await createTestApp(clock, { llm, random });
    await app.listen(0, '127.0.0.1');
    url = await app.getUrl();
    prisma = app.get(PrismaService);
    await seedTasks(prisma);
  });

  afterEach(() => {
    sockets.splice(0).forEach((socket) => socket.disconnect());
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

  const thinkingOff = (socket: Socket) => next<{ active: boolean }>(socket, 'agent:thinking', (payload) => !payload.active);

  /** A started session; the first agent question was answered. */
  async function startedSession(liveNotes = true): Promise<{ socket: Socket; sessionId: string }> {
    const user = await registerUser(app);
    const created = await request(app.getHttpServer())
      .post('/api/sessions')
      .set('Cookie', user.cookie)
      .send({ mode: 'SYSTEM_DESIGN', level: 'MID', liveNotes })
      .expect(201);
    const sessionId = (created.body as { id: string }).id;
    const socket = io(url, { transports: ['websocket'], reconnection: false, extraHeaders: { Cookie: user.cookie } });
    sockets.push(socket);
    await new Promise<void>((resolve, reject) => {
      socket.once('connect', () => resolve());
      socket.once('connect_error', reject);
    });
    await send(socket, 'session:join', { sessionId });
    const done = thinkingOff(socket);
    await send(socket, 'session:start');
    await done;
    return { socket, sessionId };
  }

  /** Sends a user message and waits until the agent turn has ended. Returns the requirements emitted on the way. */
  async function exchange(socket: Socket, text: string): Promise<RequirementEvent[]> {
    const released: RequirementEvent[] = [];
    const listener = (payload: RequirementEvent) => released.push(payload);
    socket.on('requirement:new', listener);
    const done = thinkingOff(socket);
    await send(socket, 'message:send', { text });
    await done;
    socket.off('requirement:new', listener);
    return released;
  }

  describe('planned requirements (005/A8)', () => {
    it('releases 2 requirements after 1/3 and 2/3 of the session time, each with requirement:new, phase and time', async () => {
      const { socket, sessionId } = await startedSession();
      const startedAt = clock.now();
      const planned = await prisma.requirement.findMany({ where: { sessionId }, orderBy: { id: 'asc' } });
      expect(planned).toHaveLength(2);
      const phase = await prisma.sessionPhase.findFirstOrThrow({ where: { sessionId } });

      expect(await exchange(socket, 'Pierwsza odpowiedź')).toEqual([]);
      clock.advance(5 * minute - 1);
      expect(await exchange(socket, 'Druga odpowiedź')).toEqual([]);

      clock.advance(1);
      // The silence trigger (60 s) may add own turns around this one, so the release turn is not always the last request.
      const requestsBefore = llm.requests.length;
      const first = await exchange(socket, 'Trzecia odpowiedź');
      expect(first).toEqual([
        { id: planned[0]?.id, text: planned[0]?.text, phaseId: phase.id, releasedAt: new Date(startedAt + 5 * minute).toISOString() },
      ]);
      const newContents = llm.requests.slice(requestsBefore).map((request) => request.messages.at(-1)?.content ?? '');
      expect(newContents.some((content) => content.includes(`"${planned[0]?.text}"`))).toBe(true);

      clock.advance(5 * minute - 1);
      expect(await exchange(socket, 'Czwarta odpowiedź')).toEqual([]);
      clock.advance(1);
      const second = await exchange(socket, 'Piąta odpowiedź');
      expect(second.map((requirement) => [requirement.id, requirement.releasedAt])).toEqual([
        [planned[1]?.id, new Date(startedAt + 10 * minute).toISOString()],
      ]);

      const stored = await prisma.requirement.findMany({ where: { sessionId }, orderBy: { releasedAt: 'asc' } });
      expect(stored.map((requirement) => [requirement.sessionPhaseId, requirement.releasedAt?.getTime()])).toEqual([
        [phase.id, startedAt + 5 * minute],
        [phase.id, startedAt + 10 * minute],
      ]);
      const state = await send<StateData>(socket, 'session:join', { sessionId });
      expect(state.data?.requirements).toEqual([...first, ...second]);
    });

    it('shows no unreleased requirement in the state', async () => {
      const { socket, sessionId } = await startedSession();

      const state = await send<StateData>(socket, 'session:join', { sessionId });

      expect(state.data?.requirements).toEqual([]);
    });
  });

  describe('covered topics (005/R6)', () => {
    it('keeps the expected topics the interviewer reported, so later hints name only the others', async () => {
      const { socket, sessionId } = await startedSession();
      const task = (await prisma.session.findUniqueOrThrow({ where: { id: sessionId }, include: { task: true } })).task;
      const [coveredTopic, ...otherTopics] = task.expectedTopics;
      llm.reply(interviewerReply('Dobrze.', { coveredTopics: [coveredTopic ?? ''] }));
      await exchange(socket, 'Pierwsza odpowiedź');

      await exchange(socket, 'Druga odpowiedź');

      expect(llm.requests.at(-1)?.messages.at(-1)?.content).toContain(`Topics not covered yet: ${otherTopics.join('; ')}.`);
    });
  });

  describe('live notes (005/A9)', () => {
    const notes = [
      { criterion: 'scaling', sentiment: 'POSITIVE', text: 'Dobry pomysł na cache.' },
      { criterion: 'components_responsibilities', sentiment: 'NEGATIVE', text: 'Brak kolejki.' },
    ] as const;

    it('stores the notes and emits observation:new when live notes are on', async () => {
      const { socket, sessionId } = await startedSession(true);
      const phase = await prisma.sessionPhase.findFirstOrThrow({ where: { sessionId } });
      const emitted: ObservationEvent[] = [];
      socket.on('observation:new', (payload: ObservationEvent) => emitted.push(payload));
      llm.reply(interviewerReply('Dlaczego cache?', { notes: [...notes] }));

      await exchange(socket, 'Dodam cache.');

      expect(emitted).toEqual([
        {
          id: expect.any(String) as unknown,
          phaseId: phase.id,
          criterion: 'scaling',
          criterionName: 'Skalowanie',
          sentiment: 'POSITIVE',
          text: 'Dobry pomysł na cache.',
          createdAt: new Date(clock.now()).toISOString(),
        },
        expect.objectContaining({ criterion: 'components_responsibilities', criterionName: 'Komponenty i odpowiedzialności', sentiment: 'NEGATIVE' }) as unknown,
      ]);
      const stored = await prisma.observation.findMany({ where: { sessionPhaseId: phase.id }, orderBy: { seq: 'asc' } });
      expect(stored.map((observation) => [observation.criterionKey, observation.sentiment, observation.text])).toEqual(
        notes.map((note) => [note.criterion, note.sentiment, note.text]),
      );
      const state = await send<StateData>(socket, 'session:join', { sessionId });
      expect(state.data?.observations).toEqual(emitted);
    });

    it('emits and stores no notes when live notes are off', async () => {
      const { socket, sessionId } = await startedSession(false);
      const emitted: ObservationEvent[] = [];
      socket.on('observation:new', (payload: ObservationEvent) => emitted.push(payload));
      llm.reply(interviewerReply('Dlaczego cache?', { notes: [...notes] }));
      const answer = next<MessageEvent>(socket, 'message:new', (message) => message.role === 'AGENT');

      await exchange(socket, 'Dodam cache.');

      expect((await answer).text).toBe('Dlaczego cache?');
      expect(emitted).toEqual([]);
      expect(await prisma.observation.count({ where: { sessionPhase: { sessionId } } })).toBe(0);
      expect(llm.requests.at(-1)?.messages[0]?.content).toContain('Return an empty notes list');
    });
  });

  describe('writes of the harness', () => {
    it('refuses a phase of another session for notes and requirements', async () => {
      const own = await startedSession();
      const other = await startedSession();
      const otherPhase = await prisma.sessionPhase.findFirstOrThrow({ where: { sessionId: other.sessionId } });
      const requirement = await prisma.requirement.findFirstOrThrow({ where: { sessionId: own.sessionId } });
      const sessions = app.get(SessionsService);
      const note = { criterion: 'scaling', sentiment: 'POSITIVE', text: 'Dobrze.' } as const;

      await expect(sessions.saveObservations(own.sessionId, otherPhase.id, [note])).rejects.toThrow();
      await expect(sessions.releaseRequirement(own.sessionId, requirement.id, otherPhase.id)).resolves.toBeUndefined();

      expect(await prisma.observation.count({ where: { sessionPhaseId: otherPhase.id } })).toBe(0);
      expect((await prisma.requirement.findUniqueOrThrow({ where: { id: requirement.id } })).releasedAt).toBeNull();
    });
  });
});
