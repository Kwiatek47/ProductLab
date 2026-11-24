import { FakeClock } from '../common/fake-clock';
import { EventBus, SessionEvent } from '../events/event-bus';
import { deferred, FakeLlmClient, interviewerReply } from '../llm/fake-llm.client';
import type { Board } from '../sessions/board';
import type { MessageView } from '../sessions/session-views';
import { HarnessService } from './harness.service';
import { FALLBACK_SENTENCES } from './interviewer';
import { InterviewSessions, TurnData } from './interview-sessions';

const start = Date.parse('2026-11-24T10:00:00Z');

/** Sessions in memory: one System Design session in progress. */
class InMemorySessions extends InterviewSessions {
  turn: TurnData = {
    sessionId: 's1',
    status: 'IN_PROGRESS',
    language: 'PL',
    level: 'MID',
    liveNotes: true,
    task: { title: 'Skracacz linków', text: 'Zaprojektuj skracacz.', expectedTopics: ['cache'] },
    phase: { id: 'p1', key: 'system_design' },
    phaseEndsAt: start + 15 * 60_000,
    deadlineAt: start + 15 * 60_000,
    board: { nodes: [], edges: [] },
    messages: [],
  };
  saved: MessageView[] = [];

  loadTurn(sessionId: string): Promise<TurnData | undefined> {
    return Promise.resolve(sessionId === this.turn.sessionId ? structuredClone(this.turn) : undefined);
  }

  saveAgentMessage(_sessionId: string, _phaseId: string, text: string): Promise<MessageView> {
    const message: MessageView = {
      id: `m${this.saved.length + 1}`,
      role: 'AGENT',
      source: 'TEXT',
      text,
      createdAt: new Date(start).toISOString(),
    };
    this.saved.push(message);
    this.turn.messages.push({ role: 'AGENT', text });
    return Promise.resolve(message);
  }

  addUserMessage(text: string): void {
    this.turn.messages.push({ role: 'USER', text });
  }

  setBoard(board: Board): void {
    this.turn.board = board;
  }
}

describe('HarnessService', () => {
  let sessions: InMemorySessions;
  let llm: FakeLlmClient;
  let events: SessionEvent[];
  let harness: HarnessService;
  let clock: FakeClock;

  beforeEach(() => {
    sessions = new InMemorySessions();
    llm = new FakeLlmClient();
    const bus = new EventBus();
    events = [];
    bus.subscribe((_sessionId, event) => events.push(event));
    clock = new FakeClock(start);
    harness = new HarnessService(sessions, llm, bus, clock, clock);
  });

  function agentTexts(): string[] {
    return events.flatMap((event) => (event.type === 'message:new' ? [event.payload.text] : []));
  }

  it('asks the first question on start: thinking true, the agent message, then thinking false', async () => {
    llm.reply(interviewerReply('Od czego zaczniesz?'));

    await harness.handle('s1', { type: 'start' });

    expect(events.map((event) => event.type)).toEqual(['agent:thinking', 'message:new', 'agent:thinking']);
    expect(events[0]).toEqual({ type: 'agent:thinking', payload: { active: true } });
    expect(events[2]).toEqual({ type: 'agent:thinking', payload: { active: false } });
    expect(agentTexts()).toEqual(['Od czego zaczniesz?']);
    expect(sessions.saved.map((message) => message.text)).toEqual(['Od czego zaczniesz?']);
    expect(llm.requests[0]?.messages.at(-1)?.content).toContain('first question');
  });

  it('makes one interviewer call per user message, with the message in the context', async () => {
    sessions.addUserMessage('Zacznę od bazy danych.');

    await harness.handle('s1', { type: 'user-message' });

    expect(llm.requests).toHaveLength(1);
    expect(llm.requests[0]?.messages.at(-1)?.content).toContain('User: Zacznę od bazy danych.');
    expect(llm.requests[0]?.messages.at(-1)?.content).toContain('last user message');
    expect(sessions.saved).toHaveLength(1);
  });

  it('drops the answer of a slow call when a newer user message arrives, and answers the newer one', async () => {
    const slow = deferred<string>();
    llm.reply(slow.promise, interviewerReply('Answer to the second message'));
    sessions.addUserMessage('First');
    const first = harness.handle('s1', { type: 'user-message' });
    await new Promise<void>((resolve) => setImmediate(resolve));
    expect(harness.isThinking('s1')).toBe(true);

    sessions.addUserMessage('Second');
    const second = harness.handle('s1', { type: 'user-message' });
    slow.resolve(interviewerReply('Answer to the first message'));
    await Promise.all([first, second]);

    expect(agentTexts()).toEqual(['Answer to the second message']);
    expect(sessions.saved.map((message) => message.text)).toEqual(['Answer to the second message']);
    expect(llm.requests[1]?.messages.at(-1)?.content).toMatch(/User: First\s+User: Second/);
    expect(harness.isThinking('s1')).toBe(false);
    expect(events.at(-1)).toEqual({ type: 'agent:thinking', payload: { active: false } });
  });

  it('sends the fallback sentence after two invalid answers, and the next turn works', async () => {
    llm.reply('broken', 'broken again', interviewerReply('Back to normal'));

    await harness.handle('s1', { type: 'start' });
    sessions.addUserMessage('Hello?');
    await harness.handle('s1', { type: 'user-message' });

    expect(agentTexts()).toEqual([FALLBACK_SENTENCES.PL, 'Back to normal']);
  });

  it('stop drops the answer of a running call and clears the thinking indicator (account delete)', async () => {
    const slow = deferred<string>();
    llm.reply(slow.promise);
    sessions.addUserMessage('First');
    const turn = harness.handle('s1', { type: 'user-message' });
    await new Promise<void>((resolve) => setImmediate(resolve));
    expect(harness.isThinking('s1')).toBe(true);

    harness.stop('s1');
    slow.resolve(interviewerReply('Too late'));
    await turn;

    expect(sessions.saved).toEqual([]);
    expect(agentTexts()).toEqual([]);
    expect(harness.isThinking('s1')).toBe(false);
  });

  it('takes no turn when the session is not in progress', async () => {
    sessions.turn.status = 'CREATED';

    await harness.handle('s1', { type: 'start' });

    expect(llm.requests).toHaveLength(0);
    expect(events).toEqual([]);
  });

  it('takes no turn for an unknown session', async () => {
    await harness.handle('unknown', { type: 'start' });

    expect(llm.requests).toHaveLength(0);
  });

  describe('board changes (spec 005/R7)', () => {
    const apiBoard: Board = {
      nodes: [{ id: 'n1', type: 'service', position: { x: 0, y: 0 }, data: { text: 'API' } }],
      edges: [],
    };

    /** The first question is asked, so later turns are not first turns. */
    async function afterFirstQuestion(): Promise<void> {
      llm.reply(interviewerReply('Od czego zaczniesz?'));
      await harness.handle('s1', { type: 'start' });
      events.length = 0;
    }

    function lastPrompt(): string {
      return llm.requests.at(-1)?.messages.at(-1)?.content ?? '';
    }

    it('takes a turn 10 seconds after the last change, with the board and its changes in the context', async () => {
      await afterFirstQuestion();
      sessions.setBoard(apiBoard);
      harness.boardChanged('s1');

      clock.advance(9_999);
      await clock.settle();
      expect(llm.requests).toHaveLength(1);

      llm.reply(interviewerReply('Co robi API?'));
      clock.advance(1);
      await clock.settle();

      expect(llm.requests).toHaveLength(2);
      expect(lastPrompt()).toContain('- service: "API"');
      expect(lastPrompt()).toContain('Changes since your last turn:\n- added service "API"');
      expect(lastPrompt()).toContain('changed the board');
      expect(agentTexts()).toEqual(['Co robi API?']);
    });

    it('sends no message when the agent has nothing to say about a change', async () => {
      await afterFirstQuestion();
      sessions.setBoard(apiBoard);
      llm.reply(interviewerReply(''));

      harness.boardChanged('s1');
      clock.advance(10_000);
      await clock.settle();

      expect(llm.requests).toHaveLength(2);
      expect(agentTexts()).toEqual([]);
      expect(sessions.saved).toHaveLength(1);
      expect(events.map((event) => event.type)).toEqual(['agent:thinking', 'agent:thinking']);
    });

    it('shows a change only once: the next turn compares with the board of the last turn', async () => {
      await afterFirstQuestion();
      sessions.setBoard(apiBoard);
      sessions.addUserMessage('Dodałem API.');
      await harness.handle('s1', { type: 'user-message' });
      expect(lastPrompt()).toContain('- added service "API"');

      sessions.addUserMessage('Co dalej?');
      await harness.handle('s1', { type: 'user-message' });

      expect(lastPrompt()).toContain('Changes since your last turn: none.');
    });

    it('takes no turn when the board only moved since the last turn', async () => {
      sessions.setBoard(apiBoard);
      await afterFirstQuestion();
      sessions.setBoard({ ...apiBoard, nodes: apiBoard.nodes.map((node) => ({ ...node, position: { x: 300, y: 80 } })) });

      harness.boardChanged('s1');
      clock.advance(10_000);
      await clock.settle();

      expect(llm.requests).toHaveLength(1);
      expect(events).toEqual([]);
    });

    it('still answers the user when a board change replaces the turn of a user message', async () => {
      await afterFirstQuestion();
      const slow = deferred<string>();
      // The aborted call, then an empty answer that is invalid for a user message, then the answer.
      llm.reply(slow.promise, interviewerReply(''), interviewerReply('Dlaczego cache?'));
      sessions.addUserMessage('Dodam cache.');
      const userTurn = harness.handle('s1', { type: 'user-message' });
      await new Promise<void>((resolve) => setImmediate(resolve));
      sessions.setBoard(apiBoard);
      harness.boardChanged('s1');

      clock.advance(10_000);
      slow.resolve(interviewerReply('Dropped answer'));
      await clock.settle();
      await userTurn;

      expect(llm.requests).toHaveLength(4);
      expect(lastPrompt()).toContain('last user message');
      expect(agentTexts()).toEqual(['Dlaczego cache?']);
    });

    it('stop cancels a pending board change turn and forgets the last seen board', async () => {
      sessions.setBoard(apiBoard);
      await afterFirstQuestion();
      sessions.setBoard({
        ...apiBoard,
        nodes: [...apiBoard.nodes, { id: 'n2', type: 'db', position: { x: 0, y: 0 }, data: { text: 'Users' } }],
      });
      harness.boardChanged('s1');

      harness.stop('s1');
      clock.advance(60_000);
      await clock.settle();
      expect(llm.requests).toHaveLength(1);

      sessions.addUserMessage('Jestem z powrotem.');
      await harness.handle('s1', { type: 'user-message' });
      expect(lastPrompt()).toContain('- added service "API"');
    });

    it('still asks the first question when a board change replaces the first turn', async () => {
      const slow = deferred<string>();
      llm.reply(slow.promise, interviewerReply(''), interviewerReply('Od czego zaczniesz?'));
      const startTurn = harness.handle('s1', { type: 'start' });
      await new Promise<void>((resolve) => setImmediate(resolve));
      sessions.setBoard(apiBoard);
      harness.boardChanged('s1');

      clock.advance(10_000);
      slow.resolve(interviewerReply('Dropped'));
      await clock.settle();
      await startTurn;

      expect(lastPrompt()).toContain('first question');
      expect(agentTexts()).toEqual(['Od czego zaczniesz?']);
    });
  });
});
