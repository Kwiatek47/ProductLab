import { FakeClock } from '../common/fake-clock';
import { EventBus, SessionEvent } from '../events/event-bus';
import type { SessionStatus } from '../generated/prisma/client';
import { deferred, FakeLlmClient, interviewerReply } from '../llm/fake-llm.client';
import { EMPTY_BOARD } from '../sessions/board';
import type { ObservationView, RequirementView } from '../sessions/requirement-views';
import type { MessageView, PhaseState } from '../sessions/session-views';
import type { StartedPhase } from '../sessions/sessions.service';
import { EvaluationStarter } from './evaluation-starter';
import { HarnessService } from './harness.service';
import { InterviewSessions, PhaseView, TurnData } from './interview-sessions';
import { SessionClock } from './session-clock';
import { LiveDeadline, SessionLifecycle } from './session-lifecycle';

const MINUTE = 60_000;

/** One session in memory. It is the harness port and the lifecycle port at once. */
class InMemorySession implements InterviewSessions, SessionLifecycle {
  status: SessionStatus = 'IN_PROGRESS';
  /** The status the session gets when it ends: ABANDONED when it is empty. */
  endStatus: 'EVALUATING' | 'ABANDONED' = 'EVALUATING';
  endCalls = 0;
  saved: string[] = [];
  /** The phase after the current one; undefined in the last phase. */
  nextPhase: PhaseView | undefined;
  phaseEndsAt: number;
  proposals: string[] = [];
  phaseChanges = 0;

  constructor(
    readonly sessionId: string,
    readonly deadlineAt: number,
  ) {
    this.phaseEndsAt = deadlineAt;
  }

  loadTurn(sessionId: string): Promise<TurnData | undefined> {
    if (sessionId !== this.sessionId || this.status !== 'IN_PROGRESS') return Promise.resolve(undefined);
    return Promise.resolve({
      sessionId,
      status: this.status,
      language: 'PL',
      level: 'MID',
      liveNotes: true,
      task: { title: 'Skracacz linków', text: 'Zaprojektuj skracacz.', expectedTopics: [] },
      phase: { id: 'p1', key: 'system_design' },
      startedAt: this.deadlineAt - 15 * MINUTE,
      phaseEndsAt: this.phaseEndsAt,
      deadlineAt: this.deadlineAt,
      requirements: [],
      coveredTopics: [],
      board: EMPTY_BOARD,
      messages: [],
      nextPhase: this.nextPhase,
      pendingPhaseProposal: this.proposals.length > 0,
      nextProposalAt: 0,
      earlierBoards: [],
      awaitsPhaseIntro: false,
    });
  }

  saveAgentMessage(_sessionId: string, _phaseId: string, text: string): Promise<MessageView> {
    this.saved.push(text);
    return Promise.resolve({ id: `m${this.saved.length}`, role: 'AGENT', source: 'TEXT', text, createdAt: '' });
  }

  releaseRequirement(): Promise<RequirementView | undefined> {
    return Promise.resolve(undefined);
  }

  saveObservations(): Promise<ObservationView[]> {
    return Promise.resolve([]);
  }

  addCoveredTopics(): Promise<void> {
    return Promise.resolve();
  }

  proposePhase(_sessionId: string, nextPhaseId: string): Promise<boolean> {
    this.proposals.push(nextPhaseId);
    return Promise.resolve(true);
  }

  startNextPhase(sessionId: string): Promise<StartedPhase | undefined> {
    if (sessionId !== this.sessionId || this.status !== 'IN_PROGRESS' || !this.nextPhase) return Promise.resolve(undefined);
    this.phaseChanges += 1;
    const endsAt = new Date(this.deadlineAt).toISOString();
    const phase: PhaseState = {
      id: this.nextPhase.id,
      order: 1,
      key: this.nextPhase.key,
      name: this.nextPhase.name,
      timeLimitSeconds: 900,
      status: 'ACTIVE',
      board: EMPTY_BOARD,
      boardVersion: 0,
      startedAt: new Date(this.deadlineAt - 15 * MINUTE).toISOString(),
      endsAt,
      endedAt: null,
    };
    this.nextPhase = undefined;
    this.phaseEndsAt = this.deadlineAt;
    return Promise.resolve({ phase, hasNextPhase: false });
  }

  endSession(sessionId: string): Promise<SessionStatus | undefined> {
    this.endCalls += 1;
    if (sessionId !== this.sessionId || this.status !== 'IN_PROGRESS') return Promise.resolve(undefined);
    this.status = this.endStatus;
    return Promise.resolve(this.status);
  }

  liveDeadlines(): Promise<LiveDeadline[]> {
    if (this.status !== 'IN_PROGRESS') return Promise.resolve([]);
    const phaseTimer = this.nextPhase ? { phaseEndsAt: this.phaseEndsAt } : {};
    return Promise.resolve([{ sessionId: this.sessionId, deadlineAt: this.deadlineAt, ...phaseTimer }]);
  }
}

class RecordingEvaluations extends EvaluationStarter {
  readonly started: string[] = [];
  start(sessionId: string): void {
    this.started.push(sessionId);
  }
}

describe('SessionClock', () => {
  let clock: FakeClock;
  let session: InMemorySession;
  let llm: FakeLlmClient;
  let harness: HarnessService;
  let evaluations: RecordingEvaluations;
  let events: SessionEvent[];
  let sessionClock: SessionClock;

  beforeEach(() => {
    clock = new FakeClock();
    session = new InMemorySession('s1', clock.now() + 15 * MINUTE);
    llm = new FakeLlmClient();
    const bus = new EventBus();
    events = [];
    bus.subscribe((_sessionId, event) => events.push(event));
    harness = new HarnessService(session, llm, bus, clock, clock);
    evaluations = new RecordingEvaluations();
    sessionClock = new SessionClock(session, harness, bus, clock, clock, evaluations);
  });

  afterEach(() => sessionClock.onModuleDestroy());

  /** Lets the async work started by timers and turns finish. */
  const settle = async () => {
    await clock.settle();
    await new Promise<void>((resolve) => setImmediate(resolve));
  };
  const eventTypes = () => events.map((event) => event.type);
  const statuses = () => events.flatMap((event) => (event.type === 'session:status' ? [event.payload.status] : []));

  it('emits timer:warning with 300 seconds left exactly 5 minutes before the deadline', () => {
    sessionClock.track('s1', session.deadlineAt);

    clock.advance(10 * MINUTE - 1);
    expect(eventTypes()).not.toContain('timer:warning');
    clock.advance(1);

    expect(events).toEqual([{ type: 'timer:warning', payload: { secondsLeft: 300 } }]);
  });

  it('ends the session at the deadline: EVALUATING, session:status and the evaluation starts', async () => {
    sessionClock.track('s1', session.deadlineAt);

    clock.advance(15 * MINUTE - 1);
    await settle();
    expect(statuses()).toEqual([]);
    clock.advance(1);
    await settle();

    expect(session.status).toBe('EVALUATING');
    expect(statuses()).toEqual(['EVALUATING']);
    expect(evaluations.started).toEqual(['s1']);
  });

  it('gives ABANDONED at the deadline for an empty session and starts no evaluation', async () => {
    session.endStatus = 'ABANDONED';
    sessionClock.track('s1', session.deadlineAt);

    clock.advance(15 * MINUTE);
    await settle();

    expect(statuses()).toEqual(['ABANDONED']);
    expect(evaluations.started).toEqual([]);
  });

  it('ends the session when the user asks, and the deadline later does nothing', async () => {
    sessionClock.track('s1', session.deadlineAt);

    await sessionClock.end('s1');
    clock.advance(15 * MINUTE);
    await settle();

    expect(statuses()).toEqual(['EVALUATING']);
    expect(eventTypes()).not.toContain('timer:warning');
    expect(session.endCalls).toBe(1);
  });

  it('forgets a pending own turn of the harness after the end', async () => {
    sessionClock.track('s1', session.deadlineAt);
    harness.boardChanged('s1');

    await sessionClock.end('s1');
    session.status = 'IN_PROGRESS';
    clock.advance(60_000);
    await settle();

    expect(llm.requests).toHaveLength(0);
  });

  it('emits nothing when the session already ended', async () => {
    session.status = 'ABANDONED';

    await sessionClock.end('s1');

    expect(events).toEqual([]);
    expect(evaluations.started).toEqual([]);
  });

  it('drops the answer of an interviewer call that runs at the deadline, and stops the thinking indicator', async () => {
    const slow = deferred<string>();
    llm.reply(slow.promise);
    sessionClock.track('s1', session.deadlineAt);
    void harness.handle('s1', { type: 'user-message' });
    await settle();
    expect(harness.isThinking('s1')).toBe(true);

    clock.advance(15 * MINUTE);
    slow.resolve(interviewerReply('Spóźniona odpowiedź'));
    await settle();

    expect(session.saved).toEqual([]);
    expect(eventTypes()).not.toContain('message:new');
    expect(eventTypes().slice(-2)).toEqual(['agent:thinking', 'session:status']);
    expect(events.at(-2)).toEqual({ type: 'agent:thinking', payload: { active: false } });
    expect(harness.isThinking('s1')).toBe(false);
  });

  describe('after a restart', () => {
    it('rebuilds the warning and deadline timers from the live deadlines', async () => {
      await sessionClock.onApplicationBootstrap();

      clock.advance(10 * MINUTE);
      expect(events).toEqual([{ type: 'timer:warning', payload: { secondsLeft: 300 } }]);
      clock.advance(5 * MINUTE);
      await settle();

      expect(statuses()).toEqual(['EVALUATING']);
    });

    it('ends at once a session whose deadline passed while the API was down', async () => {
      clock.advance(20 * MINUTE);

      await sessionClock.onApplicationBootstrap();
      clock.advance(0);
      await settle();

      expect(eventTypes()).toEqual(['session:status']);
      expect(session.status).toBe('EVALUATING');
    });

    it('rebuilds the phase timer of a phase that has a next one', async () => {
      session.nextPhase = { id: 'p2', key: 'ui', name: 'Projekt interfejsu' };
      session.phaseEndsAt = clock.now() + 5 * MINUTE;
      await sessionClock.onApplicationBootstrap();

      clock.advance(5 * MINUTE);
      await settle();

      expect(eventTypes()).toContain('phase:proposed');
      expect(session.proposals).toEqual(['p2']);
    });

    it('sends no late warning when the restart is inside the last 5 minutes', async () => {
      clock.advance(12 * MINUTE);

      await sessionClock.onApplicationBootstrap();
      clock.advance(2 * MINUTE);

      expect(events).toEqual([]);
    });
  });

  describe('phase change (spec 005/R14)', () => {
    beforeEach(() => {
      session.nextPhase = { id: 'p2', key: 'ui', name: 'Projekt interfejsu' };
      session.phaseEndsAt = clock.now() + 5 * MINUTE;
    });

    it('track starts the phase timer, which proposes the next phase', async () => {
      sessionClock.track('s1', session.deadlineAt, session.phaseEndsAt);

      clock.advance(5 * MINUTE);
      await settle();

      expect(events.filter((event) => event.type === 'phase:proposed')).toEqual([
        { type: 'phase:proposed', payload: { nextPhase: { id: 'p2', key: 'ui', name: 'Projekt interfejsu' } } },
      ]);
    });

    it('changePhase starts the next phase, emits phase:changed, and the agent asks about the new phase', async () => {
      sessionClock.track('s1', session.deadlineAt, session.phaseEndsAt);
      llm.reply(interviewerReply('Teraz ekrany.'));

      expect(await sessionClock.changePhase('s1')).toBe(true);
      await settle();

      const changed = events.find((event) => event.type === 'phase:changed');
      expect(changed?.payload).toMatchObject({ phase: { id: 'p2', status: 'ACTIVE' }, endsAt: new Date(session.deadlineAt).toISOString() });
      expect(eventTypes().indexOf('phase:changed')).toBeLessThan(eventTypes().indexOf('message:new'));
      expect(session.saved).toEqual(['Teraz ekrany.']);
      expect(llm.requests.at(-1)?.messages.at(-1)?.content).toContain('A new phase starts now');
    });

    it('cancels the phase timer of the old phase when the new one is the last', async () => {
      sessionClock.track('s1', session.deadlineAt, session.phaseEndsAt);
      await sessionClock.changePhase('s1');
      await settle();
      const calls = llm.requests.length;

      clock.advance(5 * MINUTE);
      await settle();

      expect(eventTypes()).not.toContain('phase:proposed');
      // Only the silence turn a minute after the phase start.
      expect(llm.requests.length).toBe(calls + 1);
    });

    it('keeps the phase timer when a user end fails', async () => {
      session.endSession = () => Promise.reject(new Error('database down'));
      sessionClock.track('s1', session.deadlineAt, session.phaseEndsAt);

      await expect(sessionClock.end('s1')).rejects.toThrow('database down');
      clock.advance(5 * MINUTE);
      await settle();

      expect(eventTypes()).toContain('phase:proposed');
    });

    it('returns false and emits nothing when there is no next phase', async () => {
      session.nextPhase = undefined;

      expect(await sessionClock.changePhase('s1')).toBe(false);
      await settle();

      expect(events).toEqual([]);
    });
  });

  it('rejects a user end that fails and keeps the deadline', async () => {
    const endSession = session.endSession.bind(session);
    session.endSession = () => Promise.reject(new Error('database down'));
    sessionClock.track('s1', session.deadlineAt);

    await expect(sessionClock.end('s1')).rejects.toThrow('database down');
    session.endSession = endSession;
    clock.advance(15 * MINUTE);
    await settle();

    expect(statuses()).toEqual(['EVALUATING']);
  });

  it('tries the end again 5 seconds after a failure at the deadline', async () => {
    const endSession = session.endSession.bind(session);
    session.endSession = () => Promise.reject(new Error('database down'));
    sessionClock.track('s1', session.deadlineAt);
    clock.advance(15 * MINUTE);
    await settle();
    session.endSession = endSession;

    clock.advance(4_999);
    await settle();
    expect(statuses()).toEqual([]);
    clock.advance(1);
    await settle();

    expect(statuses()).toEqual(['EVALUATING']);
  });

  it('cancel stops the timers of one session', async () => {
    sessionClock.track('s1', session.deadlineAt);

    sessionClock.cancel('s1');
    clock.advance(15 * MINUTE);
    await settle();

    expect(events).toEqual([]);
  });

  it('cancels all timers when the module stops', async () => {
    sessionClock.track('s1', session.deadlineAt);

    await sessionClock.onModuleDestroy();
    clock.advance(15 * MINUTE);
    await settle();

    expect(events).toEqual([]);
  });
});
