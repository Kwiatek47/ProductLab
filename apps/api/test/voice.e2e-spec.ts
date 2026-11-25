import { INestApplication } from '@nestjs/common';
import { Redis } from 'ioredis';
import { readdir, readFile, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { io, Socket } from 'socket.io-client';
import request from 'supertest';
import { App } from 'supertest/types';
import { seedTasks } from '../src/catalog/seed-tasks';
import { HarnessService } from '../src/harness/harness.service';
import { deferred, FakeLlmClient, interviewerReply } from '../src/llm/fake-llm.client';
import { PrismaService } from '../src/prisma/prisma.service';
import { REDIS } from '../src/redis/redis.module';
import { FakeSpeechToText, FakeTextToSpeech } from '../src/voice/fake-voice.clients';
import { OfflineSpeechToText, OfflineTextToSpeech } from '../src/voice/voice.clients';
import { createTestApp, FakeClock } from './test-app';
import { registerUser, TestUser } from './users';

interface Ack<T = unknown> {
  ok: boolean;
  data?: T;
  error?: { code: string; message: string };
}

interface MessageEvent {
  id: string;
  role: 'USER' | 'AGENT';
  source: 'TEXT' | 'VOICE';
  text: string;
  createdAt: string;
}

interface AudioEvent {
  messageId: string;
  audio: Buffer;
  mimeType: string;
}

interface StateData {
  status: string;
  voiceOutput: boolean;
  voiceAvailable: boolean;
}

const agentMessage = (message: MessageEvent) => message.role === 'AGENT';

/** A recording as the browser sends it. */
function recording(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { audio: Buffer.from('fake opus bytes'), mimeType: 'audio/webm;codecs=opus', durationMs: 3_000, ...overrides };
}

/** Collects everything the app writes to stdout and stderr while `action` runs. */
async function captureOutput(action: () => Promise<unknown>): Promise<string> {
  const chunks: string[] = [];
  const spies = [process.stdout, process.stderr].map((stream) =>
    jest.spyOn(stream, 'write').mockImplementation((chunk: string | Uint8Array) => {
      chunks.push(typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('latin1'));
      return true;
    }),
  );
  try {
    await action();
  } finally {
    spies.forEach((spy) => spy.mockRestore());
  }
  return chunks.join('');
}

/** Contents of the files in the temp folder changed since `since`. */
async function newTempFiles(since: number): Promise<Buffer[]> {
  const contents: Buffer[] = [];
  for (const name of await readdir(tmpdir())) {
    const path = join(tmpdir(), name);
    const info = await stat(path).catch(() => undefined);
    if (!info?.isFile() || info.mtimeMs < since || info.size > 10_000_000) continue;
    const content = await readFile(path).catch(() => undefined);
    if (content) contents.push(content);
  }
  return contents;
}

describe('Voice over WebSocket (real PostgreSQL and Redis, fake LLM and fake voice)', () => {
  let app: INestApplication<App>;
  let url: string;
  let prisma: PrismaService;
  let harness: HarnessService;
  const clock = new FakeClock();
  const llm = new FakeLlmClient();
  const speechToText = new FakeSpeechToText();
  const textToSpeech = new FakeTextToSpeech();
  const sockets: Socket[] = [];

  beforeAll(async () => {
    app = await createTestApp(clock, { llm, speechToText, textToSpeech });
    await app.listen(0, '127.0.0.1');
    url = await app.getUrl();
    prisma = app.get(PrismaService);
    harness = app.get(HarnessService);
    await seedTasks(prisma);
  });

  afterEach(() => {
    sockets.splice(0).forEach((socket) => socket.disconnect());
  });

  afterAll(async () => {
    await app.close();
  });

  async function connect(user: TestUser, target = url): Promise<Socket> {
    const socket = io(target, { transports: ['websocket'], reconnection: false, extraHeaders: { Cookie: user.cookie } });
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

  async function createdSession(user: TestUser, testApp = app): Promise<string> {
    const response = await request(testApp.getHttpServer())
      .post('/api/sessions')
      .set('Cookie', user.cookie)
      .send({ mode: 'SYSTEM_DESIGN', level: 'MID' })
      .expect(201);
    return (response.body as { id: string }).id;
  }

  /** A started session: joined, first agent question and its audio received. */
  async function startedSession(): Promise<{ socket: Socket; sessionId: string; user: TestUser }> {
    const user = await registerUser(app);
    const sessionId = await createdSession(user);
    const socket = await connect(user);
    await send(socket, 'session:join', { sessionId });
    const firstQuestion = next<MessageEvent>(socket, 'message:new', agentMessage);
    const firstAudio = next<AudioEvent>(socket, 'agent:audio');
    await send(socket, 'session:start');
    await Promise.all([firstQuestion, firstAudio]);
    return { socket, sessionId, user };
  }

  function messagesOf(sessionId: string) {
    return prisma.message.findMany({ where: { sessionPhase: { sessionId } }, orderBy: { seq: 'asc' } });
  }

  describe('voice:send', () => {
    it('A1: turns the recording into a user message with source VOICE and starts an agent turn', async () => {
      const { socket, sessionId } = await startedSession();
      speechToText.reply('Zacznę od load balancera.');
      llm.reply(interviewerReply('Dlaczego load balancer?'));
      const callsBefore = llm.requests.length;
      const userEcho = next<MessageEvent>(socket, 'message:new', (message) => message.role === 'USER');
      const answer = next<MessageEvent>(socket, 'message:new', agentMessage);
      const audio = Buffer.from('the recorded words');

      const ack = await send<MessageEvent>(socket, 'voice:send', recording({ audio }));

      expect(ack.ok).toBe(true);
      expect(ack.data).toMatchObject({ role: 'USER', source: 'VOICE', text: 'Zacznę od load balancera.' });
      expect(await userEcho).toEqual(ack.data);
      expect((await answer).text).toBe('Dlaczego load balancer?');
      expect(llm.requests.length - callsBefore).toBe(1);
      expect(llm.requests.at(-1)?.messages.at(-1)?.content).toContain('User: Zacznę od load balancera.');
      const call = speechToText.calls.at(-1);
      expect(call?.audio.equals(audio)).toBe(true);
      expect(call?.mimeType).toBe('audio/webm;codecs=opus');
      expect(call?.language).toBe('PL');
      const stored = await messagesOf(sessionId);
      expect(stored.map((message) => [message.role, message.source])).toEqual([
        ['AGENT', 'TEXT'],
        ['USER', 'VOICE'],
        ['AGENT', 'TEXT'],
      ]);
    });

    it('A3: gives INVALID_STATE while the agent thinks, without a transcription', async () => {
      const { socket, sessionId } = await startedSession();
      const slow = deferred<string>();
      llm.reply(slow.promise);
      const thinking = next<{ active: boolean }>(socket, 'agent:thinking', (payload) => payload.active);
      await send(socket, 'message:send', { text: 'Pierwsza odpowiedź' });
      await thinking;
      const callsBefore = speechToText.calls.length;

      const ack = await send(socket, 'voice:send', recording());

      expect(ack.error?.code).toBe('INVALID_STATE');
      expect(speechToText.calls.length).toBe(callsBefore);
      const answer = next<MessageEvent>(socket, 'message:new', agentMessage);
      slow.resolve(interviewerReply('Odpowiedź'));
      await answer;
      expect((await messagesOf(sessionId)).map((message) => message.source)).not.toContain('VOICE');
    });

    it('A4: leaves no audio in the database, Redis, the logs or temp files after a voice turn', async () => {
      const startedAt = Date.now() - 1_000;
      const marker = `AUDIO-MARKER-${Date.now()}`;
      const audio = Buffer.from(`${marker} ${'x'.repeat(2_000)}`);
      let sessionId = '';
      const output = await captureOutput(async () => {
        const started = await startedSession();
        sessionId = started.sessionId;
        speechToText.reply('Tekst z nagrania.');
        const answer = next<MessageEvent>(started.socket, 'message:new', agentMessage);
        const answerAudio = next<AudioEvent>(started.socket, 'agent:audio');
        await send(started.socket, 'voice:send', recording({ audio }));
        await Promise.all([answer, answerAudio]);
        // A failing transcription must not log the audio either.
        speechToText.reply(new Error('provider down'));
        await send(started.socket, 'voice:send', recording({ audio }));
      });

      const base64 = audio.toString('base64').slice(0, 40);
      expect(output).not.toContain(marker);
      expect(output).not.toContain(base64);
      const rows = JSON.stringify(
        await prisma.session.findUniqueOrThrow({
          where: { id: sessionId },
          include: { phases: { include: { messages: true, requirements: true } } },
        }),
      );
      expect(rows).toContain('Tekst z nagrania.');
      expect(rows).not.toContain(marker);
      expect(rows).not.toContain(base64);
      const redis = app.get<Redis>(REDIS);
      const keys = await redis.keys('*');
      for (const key of keys) {
        const value = (await redis.dumpBuffer(key))?.toString('latin1') ?? '';
        expect(value).not.toContain(marker);
      }
      for (const content of await newTempFiles(startedAt)) {
        expect(content.includes(marker)).toBe(false);
      }
    });

    it.each([
      ['an empty text', ''],
      ['only spaces', '   '],
    ])('A5: gives VOICE_FAILED and stores no message for %s', async (_name, transcript) => {
      const { socket, sessionId } = await startedSession();
      speechToText.reply(transcript);
      const callsBefore = llm.requests.length;

      const ack = await send(socket, 'voice:send', recording());

      expect(ack.error?.code).toBe('VOICE_FAILED');
      expect(await messagesOf(sessionId)).toHaveLength(1);
      expect(llm.requests.length).toBe(callsBefore);
    });

    it('A5: gives VOICE_FAILED when speech to text fails, and the user can type next', async () => {
      const { socket } = await startedSession();
      speechToText.reply(new Error('provider down'));

      const ack = await send(socket, 'voice:send', recording());

      expect(ack.error?.code).toBe('VOICE_FAILED');
      const typed = await send(socket, 'message:send', { text: 'Napiszę zamiast mówić.' });
      expect(typed.ok).toBe(true);
    });

    it('A6: gives VALIDATION_FAILED for audio over 60 seconds, and accepts exactly 60 seconds', async () => {
      const { socket } = await startedSession();
      const callsBefore = speechToText.calls.length;

      const tooLong = await send(socket, 'voice:send', recording({ durationMs: 60_001 }));

      expect(tooLong.error?.code).toBe('VALIDATION_FAILED');
      expect(speechToText.calls.length).toBe(callsBefore);
      const answer = next<MessageEvent>(socket, 'message:new', agentMessage);
      const limit = await send(socket, 'voice:send', recording({ durationMs: 60_000 }));
      expect(limit.ok).toBe(true);
      await answer;
    });

    it.each([
      ['an unknown mime type', recording({ mimeType: 'video/mp4' })],
      ['a mime type that is not a string', recording({ mimeType: 5 })],
      ['no audio', recording({ audio: undefined })],
      ['audio that is text', recording({ audio: 'not binary' })],
      ['empty audio', recording({ audio: Buffer.alloc(0) })],
      ['audio over 2 MB', recording({ audio: Buffer.alloc(2_000_001) })],
      ['no duration', recording({ durationMs: undefined })],
      ['a zero duration', recording({ durationMs: 0 })],
      ['a duration that is not an integer', recording({ durationMs: 1.5 })],
      ['an unknown field', recording({ text: 'Hi' })],
      ['a payload that is not an object', 'audio'],
    ])('gives VALIDATION_FAILED for %s', async (_name, payload) => {
      const { socket } = await startedSession();

      const ack = await send(socket, 'voice:send', payload);

      expect(ack.error?.code).toBe('VALIDATION_FAILED');
    });

    it('gives INVALID_STATE before session:start and before session:join', async () => {
      const user = await registerUser(app);
      const sessionId = await createdSession(user);
      const socket = await connect(user);

      const beforeJoin = await send(socket, 'voice:send', recording());
      await send(socket, 'session:join', { sessionId });
      const beforeStart = await send(socket, 'voice:send', recording());

      expect(beforeJoin.error?.code).toBe('INVALID_STATE');
      expect(beforeStart.error?.code).toBe('INVALID_STATE');
    });
  });

  describe('agent:audio', () => {
    it('A2: follows each agent message with its audio, after the message', async () => {
      const user = await registerUser(app);
      const sessionId = await createdSession(user);
      const socket = await connect(user);
      await send(socket, 'session:join', { sessionId });
      const order: string[] = [];
      socket.on('message:new', (message: MessageEvent) => order.push(`message ${message.role} ${message.id}`));
      socket.on('agent:audio', (event: AudioEvent) => order.push(`audio ${event.messageId}`));
      llm.reply(interviewerReply('Pierwsze pytanie'), interviewerReply('Drugie pytanie'));
      const firstAudio = next<AudioEvent>(socket, 'agent:audio');

      await send(socket, 'session:start');
      const first = await firstAudio;
      const secondAudio = next<AudioEvent>(socket, 'agent:audio');
      await send(socket, 'message:send', { text: 'Odpowiedź' });
      const second = await secondAudio;

      const agentIds = (await messagesOf(sessionId)).filter((message) => message.role === 'AGENT').map((m) => m.id);
      expect([first.messageId, second.messageId]).toEqual(agentIds);
      expect(Buffer.from(first.audio).toString()).toBe('audio:Pierwsze pytanie');
      expect(first.mimeType).toBe('audio/mpeg');
      expect(order.filter((entry) => entry.includes(agentIds[0] ?? '-'))).toEqual([
        `message AGENT ${agentIds[0]}`,
        `audio ${agentIds[0]}`,
      ]);
      expect(textToSpeech.calls.at(-1)).toEqual({ text: 'Drugie pytanie', language: 'PL' });
    });

    it('keeps the text answer and sends no audio when text to speech fails', async () => {
      const { socket, sessionId } = await startedSession();
      const audioIds: string[] = [];
      socket.on('agent:audio', (event: AudioEvent) => audioIds.push(event.messageId));
      textToSpeech.fail();
      llm.reply(interviewerReply('Bez dźwięku'), interviewerReply('Z dźwiękiem'));
      const silent = next<MessageEvent>(socket, 'message:new', agentMessage);
      await send(socket, 'message:send', { text: 'Pierwsza' });
      const silentMessage = await silent;
      const nextAudio = next<AudioEvent>(socket, 'agent:audio');

      await send(socket, 'message:send', { text: 'Druga' });
      const voiced = await nextAudio;

      expect(silentMessage.text).toBe('Bez dźwięku');
      expect(audioIds).toEqual([voiced.messageId]);
      expect((await messagesOf(sessionId)).map((message) => message.text)).toContain('Bez dźwięku');
    });
  });

  describe('voice:output', () => {
    it('A9: with the speaker off, agent messages come without audio and no text to speech call', async () => {
      const { socket } = await startedSession();
      const audioIds: string[] = [];
      socket.on('agent:audio', (event: AudioEvent) => audioIds.push(event.messageId));

      const ack = await send(socket, 'voice:output', { enabled: false });

      expect(ack).toEqual({ ok: true, data: { enabled: false } });
      const callsBefore = textToSpeech.calls.length;
      llm.reply(interviewerReply('Cicha odpowiedź'), interviewerReply('Głośna odpowiedź'));
      const quiet = next<MessageEvent>(socket, 'message:new', agentMessage);
      await send(socket, 'message:send', { text: 'Pierwsza' });
      await quiet;
      expect(textToSpeech.calls.length).toBe(callsBefore);

      await send(socket, 'voice:output', { enabled: true });
      const loudAudio = next<AudioEvent>(socket, 'agent:audio');
      await send(socket, 'message:send', { text: 'Druga' });
      const loud = await loudAudio;
      expect(audioIds).toEqual([loud.messageId]);
      expect(textToSpeech.calls.slice(callsBefore).map((call) => call.text)).toEqual(['Głośna odpowiedź']);
    });

    it('A9: the speaker switch at the time of a message decides its voice, also while earlier audio is still made', async () => {
      const { socket } = await startedSession();
      const audioIds: string[] = [];
      socket.on('agent:audio', (event: AudioEvent) => audioIds.push(event.messageId));
      llm.reply(interviewerReply('Pierwsza odpowiedź agenta'), interviewerReply('Druga odpowiedź agenta'));

      // The audio of the first answer is still being made when the user turns the speaker off.
      const release = textToSpeech.hold();
      const first = next<MessageEvent>(socket, 'message:new', agentMessage);
      await send(socket, 'message:send', { text: 'Pierwsza' });
      const firstMessage = await first;
      await send(socket, 'voice:output', { enabled: false });
      const second = next<MessageEvent>(socket, 'message:new', agentMessage);
      await send(socket, 'message:send', { text: 'Druga' });
      await second;
      await send(socket, 'voice:output', { enabled: true });
      const firstAudio = next<AudioEvent>(socket, 'agent:audio');
      release();
      await firstAudio;
      // The second answer came while the speaker was off: it must stay silent.
      await new Promise((resolve) => setTimeout(resolve, 200));

      expect(audioIds).toEqual([firstMessage.id]);
    });

    it('A9: keeps the speaker off after a new session:join, and a new session starts with the voice on', async () => {
      const { socket, sessionId, user } = await startedSession();
      await send(socket, 'voice:output', { enabled: false });

      const rejoined = await send<StateData>(await connect(user), 'session:join', { sessionId });

      expect(rejoined.data).toMatchObject({ voiceOutput: false, voiceAvailable: true });
      const other = await registerUser(app);
      const otherSocket = await connect(other);
      await send(otherSocket, 'session:join', { sessionId: await createdSession(other) });
      const started = await send<StateData>(otherSocket, 'session:start');
      expect(started.data).toMatchObject({ status: 'IN_PROGRESS', voiceOutput: true, voiceAvailable: true });
    });

    it.each([
      ['no payload', undefined],
      ['a string value', { enabled: 'false' }],
      ['an unknown field', { enabled: true, volume: 1 }],
    ])('gives VALIDATION_FAILED for %s', async (_name, payload) => {
      const { socket } = await startedSession();

      const ack = await send(socket, 'voice:output', payload);

      expect(ack.error?.code).toBe('VALIDATION_FAILED');
    });

    it('gives INVALID_STATE before session:start', async () => {
      const user = await registerUser(app);
      const socket = await connect(user);
      await send(socket, 'session:join', { sessionId: await createdSession(user) });

      const ack = await send(socket, 'voice:output', { enabled: false });

      expect(ack.error?.code).toBe('INVALID_STATE');
    });
  });

  describe('voice:recording', () => {
    it('R5: marks the user as recording until the recording is sent', async () => {
      const { socket, sessionId } = await startedSession();

      const ack = await send(socket, 'voice:recording', { active: true });

      expect(ack.ok).toBe(true);
      expect(harness.isRecording(sessionId)).toBe(true);
      const answer = next<MessageEvent>(socket, 'message:new', agentMessage);
      await send(socket, 'voice:send', recording());
      expect(harness.isRecording(sessionId)).toBe(false);
      await answer;
    });

    it('R5: ends the recording when the user cancels it or the connection closes', async () => {
      const { socket, sessionId } = await startedSession();
      await send(socket, 'voice:recording', { active: true });

      await send(socket, 'voice:recording', { active: false });
      expect(harness.isRecording(sessionId)).toBe(false);

      await send(socket, 'voice:recording', { active: true });
      socket.disconnect();
      await new Promise<void>((resolve) => {
        const check = () => (harness.isRecording(sessionId) ? setImmediate(check) : resolve());
        check();
      });
      expect(harness.isRecording(sessionId)).toBe(false);
    });

    it('R5: sends no agent audio while the user records, so the agent does not talk over the user', async () => {
      const { socket } = await startedSession();
      const audioIds: string[] = [];
      socket.on('agent:audio', (event: AudioEvent) => audioIds.push(event.messageId));
      await send(socket, 'voice:recording', { active: true });
      const callsBefore = textToSpeech.calls.length;
      const answer = next<MessageEvent>(socket, 'message:new', agentMessage);

      llm.reply(interviewerReply('Bez głosu'), interviewerReply('Z głosem'));
      await send(socket, 'message:send', { text: 'Napisane w trakcie nagrania' });
      await answer;
      // The audio of a later message proves that the audio of the first one was never made.
      await send(socket, 'voice:recording', { active: false });
      const laterAudio = next<AudioEvent>(socket, 'agent:audio');
      await send(socket, 'message:send', { text: 'Po nagraniu' });
      const later = await laterAudio;

      expect(audioIds).toEqual([later.messageId]);
      expect(textToSpeech.calls.slice(callsBefore).map((call) => call.text)).toEqual(['Z głosem']);
    });

    it('R4: accepts a recording that started before the agent began to think', async () => {
      const { socket, sessionId } = await startedSession();
      await send(socket, 'voice:recording', { active: true });
      const slow = deferred<string>();
      llm.reply(slow.promise, interviewerReply('Odpowiedź na nagranie'));
      const thinking = next<{ active: boolean }>(socket, 'agent:thinking', (payload) => payload.active);
      await send(socket, 'message:send', { text: 'Wysłane tuż przed nagraniem' });
      await thinking;
      speechToText.reply('Dłuższa odpowiedź głosem.');
      const answer = next<MessageEvent>(socket, 'message:new', (message) => message.text === 'Odpowiedź na nagranie');

      const ack = await send<MessageEvent>(socket, 'voice:send', recording());
      slow.resolve(interviewerReply('Odpowiedź na tekst'));

      expect(ack.data).toMatchObject({ source: 'VOICE', text: 'Dłuższa odpowiedź głosem.' });
      await answer;
      const texts = (await messagesOf(sessionId)).map((message) => message.text);
      expect(texts).not.toContain('Odpowiedź na tekst');
    });

    it('gives VALIDATION_FAILED for a value that is not a boolean, and INVALID_STATE before a join', async () => {
      const { socket } = await startedSession();
      const fresh = await connect(await registerUser(app));

      const invalid = await send(socket, 'voice:recording', { active: 'yes' });
      const notJoined = await send(fresh, 'voice:recording', { active: true });

      expect(invalid.error?.code).toBe('VALIDATION_FAILED');
      expect(notJoined.error?.code).toBe('INVALID_STATE');
    });
  });

  describe('without ElevenLabs keys', () => {
    let offlineApp: INestApplication<App>;
    let offlineUrl: string;

    beforeAll(async () => {
      offlineApp = await createTestApp(clock, {
        llm,
        speechToText: new OfflineSpeechToText(),
        textToSpeech: new OfflineTextToSpeech(),
      });
      await offlineApp.listen(0, '127.0.0.1');
      offlineUrl = await offlineApp.getUrl();
    });

    afterAll(async () => {
      await offlineApp.close();
    });

    it('reports voice as unavailable, sends no audio and answers a recording with VOICE_FAILED', async () => {
      const user = await registerUser(offlineApp);
      const sessionId = await createdSession(user, offlineApp);
      const socket = await connect(user, offlineUrl);
      const joined = await send<StateData>(socket, 'session:join', { sessionId });
      const audioEvents: unknown[] = [];
      socket.on('agent:audio', (event: unknown) => audioEvents.push(event));
      const first = next<MessageEvent>(socket, 'message:new', agentMessage);
      await send(socket, 'session:start');
      await first;

      const ack = await send(socket, 'voice:send', recording());

      expect(joined.data).toMatchObject({ voiceAvailable: false, voiceOutput: true });
      expect(ack.error).toEqual({ code: 'VOICE_FAILED', message: 'Voice is not configured on the server' });
      const typed = next<MessageEvent>(socket, 'message:new', agentMessage);
      await send(socket, 'message:send', { text: 'Piszę' });
      await typed;
      expect(audioEvents).toEqual([]);
    });
  });
});
