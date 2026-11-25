import { FakeClock } from '../common/fake-clock';
import { EventBus, SessionEvent } from '../events/event-bus';
import { deferred, FakeLlmClient, interviewerReply } from '../llm/fake-llm.client';
import type { ObservationView, RequirementView } from '../sessions/requirement-views';
import type { Board } from '../sessions/board';
import type { MessageView } from '../sessions/session-views';
import { HarnessService } from './harness.service';
import { FALLBACK_SENTENCES, InterviewerNote } from './interviewer';
import { InterviewSessions, TurnData } from './interview-sessions';
import { OWN_TURN_SPACING_MS } from './own-turn-triggers';

const start = Date.parse('2026-11-24T10:00:00Z');
const minuteMs = 60_000;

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
    startedAt: start,
    phaseEndsAt: start + 15 * 60_000,
    deadlineAt: start + 15 * 60_000,
    requirements: [],
    coveredTopics: [],
    board: { nodes: [], edges: [] },
    messages: [],
    nextPhase: undefined,
    pendingPhaseProposal: false,
    nextProposalAt: 0,
    earlierBoards: [],
    awaitsPhaseIntro: false,
  };
  saved: MessageView[] = [];
  proposals: string[] = [];
  released: RequirementView[] = [];
  observations: ObservationView[] = [];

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
    this.turn.awaitsPhaseIntro = false;
    return Promise.resolve(message);
  }

  releaseRequirement(_sessionId: string, requirementId: string, phaseId: string): Promise<RequirementView | undefined> {
    const requirement = this.turn.requirements.find((candidate) => candidate.id === requirementId);
    if (!requirement || requirement.released) return Promise.resolve(undefined);
    requirement.released = true;
    const view = { id: requirement.id, text: requirement.text, phaseId, releasedAt: new Date(start).toISOString() };
    this.released.push(view);
    return Promise.resolve(view);
  }

  saveObservations(_sessionId: string, phaseId: string, notes: InterviewerNote[]): Promise<ObservationView[]> {
    const views = notes.map((note, index) => ({
      id: `o${this.observations.length + index + 1}`,
      phaseId,
      criterion: note.criterion,
      criterionName: note.criterion,
      sentiment: note.sentiment,
      text: note.text,
      createdAt: new Date(start).toISOString(),
    }));
    this.observations.push(...views);
    return Promise.resolve(views);
  }

  addCoveredTopics(_sessionId: string, topics: string[]): Promise<void> {
    this.turn.coveredTopics = [...new Set([...this.turn.coveredTopics, ...topics])];
    return Promise.resolve();
  }

  proposePhase(_sessionId: string, nextPhaseId: string): Promise<boolean> {
    if (this.turn.pendingPhaseProposal) return Promise.resolve(false);
    this.turn.pendingPhaseProposal = true;
    this.proposals.push(nextPhaseId);
    return Promise.resolve(true);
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

  describe('planned requirements (spec 005/R11)', () => {
    const minute = 60_000;

    beforeEach(() => {
      sessions.turn.requirements = [
        { id: 'r1', text: 'Linki wygasają po 30 dniach.', released: false },
        { id: 'r2', text: 'Liczba kliknięć każdego linku.', released: false },
      ];
      sessions.addUserMessage('Pierwsza odpowiedź');
      sessions.addUserMessage('Druga odpowiedź');
    });

    async function turnAt(minutes: number): Promise<string> {
      clock.advance(start + minutes * minute - clock.now());
      const before = llm.requests.length;
      await harness.handle('s1', { type: 'user-message' });
      return llm.requests[before]?.messages.at(-1)?.content ?? '';
    }

    function releasedIds(): string[] {
      return events.flatMap((event) => (event.type === 'requirement:new' ? [event.payload.id] : []));
    }

    it('releases 2 requirements after 1/3 and 2/3 of the session time, each with requirement:new and the phase', async () => {
      expect(await turnAt(4.9)).not.toContain('new requirement');
      expect(releasedIds()).toEqual([]);

      expect(await turnAt(5)).toContain('"Linki wygasają po 30 dniach."');
      expect(releasedIds()).toEqual(['r1']);
      expect(await turnAt(9.9)).not.toContain('new requirement');
      expect(releasedIds()).toEqual(['r1']);

      expect(await turnAt(10)).toContain('"Liczba kliknięć każdego linku."');
      expect(releasedIds()).toEqual(['r1', 'r2']);
      expect(sessions.released.map((requirement) => requirement.phaseId)).toEqual(['p1', 'p1']);
      await turnAt(14);
      expect(releasedIds()).toEqual(['r1', 'r2']);
    });

    it('emits requirement:new before the agent message that announces it', async () => {
      await turnAt(5);

      expect(events.map((event) => event.type)).toEqual([
        'agent:thinking',
        'requirement:new',
        'message:new',
        'agent:thinking',
      ]);
    });

    it('waits until the user sent 2 messages', async () => {
      sessions.turn.messages = [{ role: 'USER', text: 'Jedyna odpowiedź' }];

      await turnAt(12);

      expect(releasedIds()).toEqual([]);
    });

    it('keeps the requirement when the interviewer fails, and releases it in the next turn', async () => {
      llm.reply('broken', 'broken again');
      await turnAt(5);
      expect(releasedIds()).toEqual([]);

      await turnAt(5.5);

      expect(releasedIds()).toEqual(['r1']);
    });

    it('keeps the requirement when a newer event drops the turn', async () => {
      const slow = deferred<string>();
      llm.reply(slow.promise);
      clock.advance(start + 5 * minute - clock.now());
      const first = harness.handle('s1', { type: 'user-message' });
      await new Promise<void>((resolve) => setImmediate(resolve));
      const second = harness.handle('s1', { type: 'user-message' });
      slow.resolve(interviewerReply('Dropped'));
      await Promise.all([first, second]);

      expect(releasedIds()).toEqual(['r1']);
      expect(llm.requests[1]?.messages.at(-1)?.content).toContain('"Linki wygasają po 30 dniach."');
    });

    it('releases on a board change turn and then the agent must speak', async () => {
      sessions.turn.messages.push({ role: 'AGENT', text: 'Narysuj to.' });
      sessions.setBoard({
        nodes: [{ id: 'n1', type: 'service', position: { x: 0, y: 0 }, data: { text: 'API' } }],
        edges: [],
      });
      // An empty "say" is not valid in a turn that gives a requirement: it is retried.
      llm.reply(interviewerReply(''), interviewerReply('Nowe wymaganie jest na liście.'));
      clock.advance(5 * minute);
      harness.boardChanged('s1');

      clock.advance(10_000);
      await clock.settle();

      expect(llm.requests).toHaveLength(2);
      expect(llm.requests[0]?.messages.at(-1)?.content).toContain('changed the board');
      expect(llm.requests[0]?.messages.at(-1)?.content).not.toContain('empty "say"');
      expect(releasedIds()).toEqual(['r1']);
      expect(agentTexts()).toEqual(['Nowe wymaganie jest na liście.']);
    });

    it('puts the released requirements, one per line, into the context of later turns', async () => {
      const systemOf = () => llm.requests.at(-1)?.messages[0]?.content ?? '';
      await turnAt(5);

      await turnAt(6);
      expect(systemOf()).toContain('New requirements already given to the candidate:\n- Linki wygasają po 30 dniach.\n\n');
      expect(systemOf()).not.toContain('Liczba kliknięć');

      await turnAt(10);
      await turnAt(11);
      expect(systemOf()).toContain(
        'New requirements already given to the candidate:\n- Linki wygasają po 30 dniach.\n- Liczba kliknięć każdego linku.\n',
      );
    });
  });

  describe('live notes (spec 005/R12)', () => {
    const note = (criterion: string, text: string): InterviewerNote => ({ criterion, sentiment: 'POSITIVE', text });

    it('stores the notes of the phase criteria and emits observation:new for each, after the message', async () => {
      llm.reply(
        interviewerReply('Dobrze.', {
          notes: [note('scaling', 'Dobry pomysł na cache.'), note('unknown', 'Pominięta'), note('components_responsibilities', 'Jasne role.')],
        }),
      );

      await harness.handle('s1', { type: 'start' });

      expect(sessions.observations.map((observation) => observation.text)).toEqual(['Dobry pomysł na cache.', 'Jasne role.']);
      expect(events.map((event) => event.type)).toEqual([
        'agent:thinking',
        'message:new',
        'observation:new',
        'observation:new',
        'agent:thinking',
      ]);
      expect(events[2]).toEqual({ type: 'observation:new', payload: sessions.observations[0] });
    });

    it('stores and emits no notes when live notes are off', async () => {
      sessions.turn.liveNotes = false;
      llm.reply(interviewerReply('Dobrze.', { notes: [note('scaling', 'Nie powinno się pojawić.')] }));

      await harness.handle('s1', { type: 'start' });

      expect(sessions.observations).toEqual([]);
      expect(events.some((event) => event.type === 'observation:new')).toBe(false);
      expect(llm.requests[0]?.messages[0]?.content).toContain('Return an empty notes list');
    });
  });

  describe('covered topics (spec 005/R6)', () => {
    it('stores the expected topics the interviewer reports and leaves them out of the next hint', async () => {
      sessions.turn.task.expectedTopics = ['cache', 'database'];
      llm.reply(interviewerReply('Dobrze.', { coveredTopics: ['Cache', 'something else'] }));

      await harness.handle('s1', { type: 'start' });
      sessions.addUserMessage('Dalej');
      await harness.handle('s1', { type: 'user-message' });

      expect(sessions.turn.coveredTopics).toEqual(['cache']);
      expect(llm.requests[0]?.messages.at(-1)?.content).toContain('Topics not covered yet: cache; database.');
      expect(llm.requests[1]?.messages.at(-1)?.content).toContain('Topics not covered yet: database.');
    });
  });

  it('names no topics in the hint when the task has no expected topics', async () => {
    sessions.turn.task.expectedTopics = [];

    await harness.handle('s1', { type: 'start' });

    expect(llm.requests[0]?.messages.at(-1)?.content).not.toMatch(/topics/i);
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

  describe('recording (spec 006/R5)', () => {
    const minute = 60_000;
    const apiBoard: Board = {
      nodes: [{ id: 'n1', type: 'service', position: { x: 0, y: 0 }, data: { text: 'API' } }],
      edges: [],
    };

    /** The first question is asked and the board has a new element, so a board change turn has work. */
    async function readyForBoardTurn(): Promise<void> {
      llm.reply(interviewerReply('Od czego zaczniesz?'));
      await harness.handle('s1', { type: 'start' });
      events.length = 0;
      sessions.setBoard(apiBoard);
    }

    /** Waits until the turn reached the interviewer call. */
    async function untilThinking(): Promise<void> {
      while (!harness.isThinking('s1')) await new Promise<void>((resolve) => setImmediate(resolve));
    }

    it('knows while the user records, and forgets it when the recording ends', () => {
      harness.setRecording('s1', true);
      expect(harness.isRecording('s1')).toBe(true);
      expect(harness.isRecording('s2')).toBe(false);

      harness.setRecording('s1', false);

      expect(harness.isRecording('s1')).toBe(false);
    });

    it('forgets a recording after 65 seconds, so a lost client cannot block the agent', () => {
      harness.setRecording('s1', true);

      clock.advance(65_000);
      expect(harness.isRecording('s1')).toBe(true);
      clock.advance(1);

      expect(harness.isRecording('s1')).toBe(false);
    });

    it('still answers a user message while the user records', async () => {
      harness.setRecording('s1', true);
      sessions.addUserMessage('Typed while recording');

      await harness.handle('s1', { type: 'user-message' });

      expect(sessions.saved).toHaveLength(1);
    });

    it('takes no board change turn while the user records, and tries again after the recording', async () => {
      await readyForBoardTurn();
      harness.setRecording('s1', true);
      harness.boardChanged('s1');

      clock.advance(10_000);
      await clock.settle();
      expect(llm.requests).toHaveLength(1);
      expect(events).toEqual([]);

      harness.setRecording('s1', false);
      llm.reply(interviewerReply('Co robi API?'));
      clock.advance(20_000);
      await clock.settle();

      expect(llm.requests).toHaveLength(2);
      expect(llm.requests[1]?.messages.at(-1)?.content).toContain('- added service "API"');
      expect(agentTexts()).toEqual(['Co robi API?']);
    });

    it('drops a board change answer when the user starts recording during the call', async () => {
      await readyForBoardTurn();
      const slow = deferred<string>();
      llm.reply(slow.promise);
      harness.boardChanged('s1');
      clock.advance(10_000);
      await untilThinking();

      harness.setRecording('s1', true);
      slow.resolve(interviewerReply('Too late'));
      await clock.settle();

      expect(agentTexts()).toEqual([]);
      expect(sessions.saved).toHaveLength(1);
      expect(harness.isThinking('s1')).toBe(false);
    });

    it('still gives a due requirement when the user starts recording during a board change turn', async () => {
      // As in "planned requirements": with 2 requirements the first one is due after 1/3 of the time.
      sessions.turn.requirements = [
        { id: 'r1', text: 'Linki wygasają po 30 dniach.', released: false },
        { id: 'r2', text: 'Liczba kliknięć każdego linku.', released: false },
      ];
      sessions.addUserMessage('Pierwsza odpowiedź');
      sessions.addUserMessage('Druga odpowiedź');
      sessions.turn.messages.push({ role: 'AGENT', text: 'Narysuj to.' });
      sessions.setBoard(apiBoard);
      const slow = deferred<string>();
      llm.reply(slow.promise);
      clock.advance(5 * minute);
      harness.boardChanged('s1');
      clock.advance(10_000);
      await untilThinking();

      harness.setRecording('s1', true);
      slow.resolve(interviewerReply('Nowe wymaganie jest na liście.'));
      await clock.settle();

      expect(events.flatMap((event) => (event.type === 'requirement:new' ? [event.payload.id] : []))).toEqual(['r1']);
      expect(agentTexts()).toEqual(['Nowe wymaganie jest na liście.']);
    });
  });

  describe('silence (spec 005/R7)', () => {
    const second = 1000;

    function lastPrompt(): string {
      return llm.requests.at(-1)?.messages.at(-1)?.content ?? '';
    }

    it('takes a turn 60 seconds after the last user message, and the agent speaks', async () => {
      sessions.addUserMessage('Zacznę od bazy.');
      await harness.handle('s1', { type: 'user-message' });
      events.length = 0;

      clock.advance(60 * second - 1);
      await clock.settle();
      expect(llm.requests).toHaveLength(1);

      llm.reply(interviewerReply('Jak Ci idzie?'));
      clock.advance(1);
      await clock.settle();

      expect(llm.requests).toHaveLength(2);
      expect(lastPrompt()).toContain('for 60 seconds');
      expect(agentTexts()).toEqual(['Jak Ci idzie?']);
    });

    it('counts the 60 seconds again from the next user message or board change', async () => {
      await harness.handle('s1', { type: 'start' });
      clock.advance(40 * second);
      sessions.addUserMessage('Odpowiedź');
      await harness.handle('s1', { type: 'user-message' });
      clock.advance(40 * second);
      sessions.setBoard({ nodes: [{ id: 'n1', type: 'db', position: { x: 0, y: 0 }, data: { text: 'Users' } }], edges: [] });
      harness.boardChanged('s1');
      clock.advance(59 * second);
      await clock.settle();
      // The start, the message and the board change turn: no silence turn yet.
      expect(llm.requests).toHaveLength(3);

      clock.advance(1 * second);
      await clock.settle();

      expect(llm.requests).toHaveLength(4);
      expect(lastPrompt()).toContain('for 60 seconds');
    });

    it('takes no silence turn while the user records, and tries again later', async () => {
      await harness.handle('s1', { type: 'start' });
      harness.setRecording('s1', true);
      clock.advance(60 * second);
      await clock.settle();
      expect(llm.requests).toHaveLength(1);

      harness.setRecording('s1', false);
      clock.advance(60 * second);
      await clock.settle();

      expect(llm.requests).toHaveLength(2);
      expect(lastPrompt()).toContain('for 60 seconds');
    });

    it('takes one silence turn per quiet time, not one every minute', async () => {
      await harness.handle('s1', { type: 'start' });
      clock.advance(5 * minuteMs);
      await clock.settle();

      expect(llm.requests).toHaveLength(2);
    });
  });

  describe('phase changes (spec 005/R13, R14)', () => {
    const phaseEndsAt = start + 15 * minuteMs;
    const nextPhase = { id: 'p2', key: 'ui', name: 'Projekt interfejsu' };

    /**
     * A Product Decomposition session in its first phase, 30 seconds before
     * the phase ends, after a user message. Silence comes only after the phase end.
     */
    async function inFirstPhase(): Promise<void> {
      clock.advance(phaseEndsAt - 30_000 - clock.now());
      sessions.turn.phase = { id: 'p1', key: 'product_sense' };
      sessions.turn.phaseEndsAt = phaseEndsAt;
      sessions.turn.deadlineAt = start + 45 * minuteMs;
      sessions.turn.nextPhase = nextPhase;
      await harness.handle('s1', { type: 'start' });
      sessions.addUserMessage('Użytkownicy to studenci.');
      await harness.handle('s1', { type: 'user-message' });
      events.length = 0;
    }

    function proposedPhases(): unknown[] {
      return events.flatMap((event) => (event.type === 'phase:proposed' ? [event.payload] : []));
    }

    it('proposes the next phase when the phase timer passes: the agent says so, then phase:proposed', async () => {
      await inFirstPhase();
      harness.trackPhase('s1', phaseEndsAt);
      llm.reply(interviewerReply('Czas tej fazy minął. Proponuję przejść dalej.'));

      clock.advance(phaseEndsAt - clock.now());
      await clock.settle();

      expect(llm.requests.at(-1)?.messages.at(-1)?.content).toContain('propose moving to the next phase, Projekt interfejsu');
      expect(events.map((event) => event.type)).toEqual(['agent:thinking', 'message:new', 'phase:proposed', 'agent:thinking']);
      expect(proposedPhases()).toEqual([{ nextPhase }]);
      expect(sessions.proposals).toEqual(['p2']);
    });

    it('proposes the next phase when the interviewer sets requestPhaseChange', async () => {
      await inFirstPhase();
      sessions.addUserMessage('Mam już metryki.');
      llm.reply(interviewerReply('Dobrze, możemy iść dalej.', { requestPhaseChange: true }));

      await harness.handle('s1', { type: 'user-message' });

      expect(proposedPhases()).toEqual([{ nextPhase }]);
    });

    it('tells the interviewer about the next phase it may request, after a user message (T24)', async () => {
      await inFirstPhase();
      sessions.addUserMessage('Skończyłem tę część, możemy iść dalej?');
      llm.reply(interviewerReply('Proponuję przejść do projektu interfejsu.', { requestPhaseChange: true }));

      await harness.handle('s1', { type: 'user-message' });

      expect(llm.requests.at(-1)?.messages.at(-1)?.content).toContain('set "requestPhaseChange" to true');
      expect(llm.requests.at(-1)?.messages.at(-1)?.content).toContain('Projekt interfejsu');
      expect(proposedPhases()).toEqual([{ nextPhase }]);
    });

    it('does not offer requestPhaseChange while a proposal waits for the user (T24)', async () => {
      await inFirstPhase();
      sessions.turn.pendingPhaseProposal = true;
      sessions.addUserMessage('Jeszcze jedno pytanie.');
      llm.reply(interviewerReply('Jasne.'));

      await harness.handle('s1', { type: 'user-message' });

      expect(llm.requests.at(-1)?.messages.at(-1)?.content).not.toContain('requestPhaseChange');
    });

    it('makes no proposal in the last phase, for the timer or for requestPhaseChange', async () => {
      sessions.turn.phaseEndsAt = start + 10 * minuteMs;
      await harness.handle('s1', { type: 'start' });
      harness.trackPhase('s1', start + 10 * minuteMs);
      sessions.addUserMessage('Skończyłem.');
      llm.reply(interviewerReply('Dobrze.', { requestPhaseChange: true }));
      await harness.handle('s1', { type: 'user-message' });
      const calls = llm.requests.length;

      clock.advance(1 * minuteMs);
      await clock.settle();
      clock.advance(9 * minuteMs);
      await clock.settle();

      expect(proposedPhases()).toEqual([]);
      // Only the silence turn after the message; the phase timer makes no call in the last phase.
      expect(llm.requests.length).toBe(calls + 1);
    });

    it('makes no second proposal while one waits for the user', async () => {
      await inFirstPhase();
      sessions.turn.pendingPhaseProposal = true;
      harness.trackPhase('s1', phaseEndsAt);
      const calls = llm.requests.length;
      clock.advance(phaseEndsAt - clock.now());
      await clock.settle();
      sessions.addUserMessage('Jeszcze chwilę.');
      llm.reply(interviewerReply('Jasne.', { requestPhaseChange: true }));
      await harness.handle('s1', { type: 'user-message' });

      expect(proposedPhases()).toEqual([]);
      expect(llm.requests.at(-1)?.messages.at(-1)?.content).not.toContain('propose moving');
      // The timer made no call; the user message did.
      expect(llm.requests.length).toBe(calls + 1);
    });

    it('makes no proposal before nextProposalAt, the time after a decline', async () => {
      await inFirstPhase();
      sessions.turn.nextProposalAt = clock.now() + 3 * minuteMs;
      sessions.addUserMessage('Gotowe.');
      llm.reply(interviewerReply('Ok.', { requestPhaseChange: true }));
      await harness.handle('s1', { type: 'user-message' });
      expect(proposedPhases()).toEqual([]);

      clock.advance(3 * minuteMs);
      sessions.addUserMessage('Teraz naprawdę gotowe.');
      llm.reply(interviewerReply('Ok.', { requestPhaseChange: true }));
      await harness.handle('s1', { type: 'user-message' });

      expect(proposedPhases()).toEqual([{ nextPhase }]);
    });

    it('proposes in a user message turn when the phase time is up, also after the timer turn was dropped', async () => {
      await inFirstPhase();
      clock.advance(phaseEndsAt - clock.now());
      sessions.addUserMessage('Co dalej?');
      llm.reply(interviewerReply('Czas minął, przejdźmy dalej.'));

      await harness.handle('s1', { type: 'user-message' });

      expect(proposedPhases()).toEqual([{ nextPhase }]);
    });

    it('proposes after the phase time even when the interviewer fails twice', async () => {
      await inFirstPhase();
      harness.trackPhase('s1', phaseEndsAt);
      llm.reply('not json', 'still not json');

      clock.advance(phaseEndsAt - clock.now());
      await clock.settle();

      expect(agentTexts()).toEqual([FALLBACK_SENTENCES.PL]);
      expect(proposedPhases()).toEqual([{ nextPhase }]);
    });

    it('tries the proposal again when the turn that should propose fails', async () => {
      await inFirstPhase();
      harness.trackPhase('s1', phaseEndsAt);
      const save = sessions.saveAgentMessage.bind(sessions);
      sessions.saveAgentMessage = () => Promise.reject(new Error('database down'));

      clock.advance(phaseEndsAt - clock.now());
      await clock.settle();
      expect(proposedPhases()).toEqual([]);
      sessions.saveAgentMessage = save;
      clock.advance(OWN_TURN_SPACING_MS);
      await clock.settle();

      expect(proposedPhases()).toEqual([{ nextPhase }]);
    });

    it('waits with the phase timer turn while the user records', async () => {
      await inFirstPhase();
      harness.trackPhase('s1', phaseEndsAt);
      harness.setRecording('s1', true);
      clock.advance(phaseEndsAt - clock.now());
      await clock.settle();
      expect(proposedPhases()).toEqual([]);

      harness.setRecording('s1', false);
      clock.advance(20_000);
      await clock.settle();

      expect(proposedPhases()).toEqual([{ nextPhase }]);
    });

    it('still answers the user when a phase timer turn replaces the turn of a user message', async () => {
      await inFirstPhase();
      sessions.turn.nextPhase = undefined;
      harness.trackPhase('s1', phaseEndsAt);
      const slow = deferred<string>();
      llm.reply(slow.promise, interviewerReply('Odpowiedź na wiadomość'));
      sessions.addUserMessage('Pytanie tuż przed końcem fazy');
      const userTurn = harness.handle('s1', { type: 'user-message' });
      await new Promise<void>((resolve) => setImmediate(resolve));

      clock.advance(phaseEndsAt - clock.now());
      slow.resolve(interviewerReply('Dropped'));
      await clock.settle();
      await userTurn;

      expect(llm.requests.at(-1)?.messages.at(-1)?.content).toContain('last user message');
      expect(agentTexts()).toEqual(['Odpowiedź na wiadomość']);
    });

    it('cancels the phase timer when it is tracked again without a time', async () => {
      await inFirstPhase();
      harness.trackPhase('s1', phaseEndsAt);
      harness.trackPhase('s1', undefined);

      clock.advance(phaseEndsAt - clock.now());
      await clock.settle();

      expect(proposedPhases()).toEqual([]);
    });

    it('starts a new phase with a turn that introduces it and asks its first question', async () => {
      await inFirstPhase();
      llm.reply(interviewerReply('Teraz ekrany. Od którego zaczniesz?'));

      await harness.handle('s1', { type: 'phase-start' });

      expect(llm.requests.at(-1)?.messages.at(-1)?.content).toContain('A new phase starts now');
      expect(agentTexts()).toEqual(['Teraz ekrany. Od którego zaczniesz?']);
    });

    it('still introduces the new phase when an own trigger replaces the phase start turn', async () => {
      await inFirstPhase();
      sessions.turn.phase = { id: 'p2', key: 'ui' };
      sessions.turn.awaitsPhaseIntro = true;
      const slow = deferred<string>();
      llm.reply(slow.promise, interviewerReply('Teraz ekrany.'));
      const phaseStart = harness.handle('s1', { type: 'phase-start' });
      await new Promise<void>((resolve) => setImmediate(resolve));
      harness.boardChanged('s1');

      clock.advance(10_000);
      slow.resolve(interviewerReply('Dropped'));
      await clock.settle();
      await phaseStart;

      expect(llm.requests.at(-1)?.messages.at(-1)?.content).toContain('A new phase starts now');
      expect(agentTexts()).toEqual(['Teraz ekrany.']);
    });

    it('sets the phase timer again when it fires a moment before the phase end', async () => {
      await inFirstPhase();
      harness.trackPhase('s1', phaseEndsAt);
      // The timer fires 1 ms early, as a system timer can.
      sessions.turn.phaseEndsAt = phaseEndsAt + 1;

      clock.advance(phaseEndsAt - clock.now());
      await clock.settle();
      expect(proposedPhases()).toEqual([]);
      clock.advance(OWN_TURN_SPACING_MS);
      await clock.settle();

      expect(proposedPhases()).toEqual([{ nextPhase }]);
    });

    it('sets the phase timer to the end of the pause after a decline, when it fires during the pause', async () => {
      await inFirstPhase();
      sessions.turn.nextProposalAt = phaseEndsAt + 3 * minuteMs;
      harness.trackPhase('s1', phaseEndsAt);

      clock.advance(phaseEndsAt - clock.now());
      await clock.settle();
      expect(proposedPhases()).toEqual([]);
      // The silence turn at 30 seconds runs inside the pause and proposes nothing.
      clock.advance(1 * minuteMs);
      await clock.settle();
      expect(proposedPhases()).toEqual([]);
      clock.advance(2 * minuteMs);
      await clock.settle();

      expect(proposedPhases()).toEqual([{ nextPhase }]);
    });
  });

  it('puts the boards of earlier phases into the context, as text (spec 005/R8)', async () => {
    sessions.turn.phase = { id: 'p2', key: 'ui' };
    sessions.turn.earlierBoards = [
      {
        phaseName: 'Product sense',
        board: { nodes: [{ id: 'n1', type: 'user', position: { x: 0, y: 0 }, data: { text: 'Student' } }], edges: [] },
      },
    ];

    await harness.handle('s1', { type: 'start' });

    const prompt = llm.requests[0]?.messages.at(-1)?.content ?? '';
    expect(prompt).toContain('Boards of earlier phases:\nPhase Product sense:\nBoard (1 elements, 0 connections):');
    expect(prompt).toContain('- user: "Student"');
  });
});
