import { Clock } from '../common/clock';
import { EventBus, SessionEvent } from '../events/event-bus';
import { deferred, FakeLlmClient, interviewerReply } from '../llm/fake-llm.client';
import type { ObservationView, RequirementView } from '../sessions/requirement-views';
import type { MessageView } from '../sessions/session-views';
import { HarnessService } from './harness.service';
import { FALLBACK_SENTENCES, InterviewerNote } from './interviewer';
import { InterviewSessions, TurnData } from './interview-sessions';

const start = Date.parse('2026-11-24T10:00:00Z');

class FakeClock extends Clock {
  current = start;
  now(): number {
    return this.current;
  }
}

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
    messages: [],
  };
  saved: MessageView[] = [];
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

  addUserMessage(text: string): void {
    this.turn.messages.push({ role: 'USER', text });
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
    clock = new FakeClock();
    harness = new HarnessService(sessions, llm, bus, clock);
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
      clock.current = start + minutes * minute;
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
      clock.current = start + 5 * minute;
      const first = harness.handle('s1', { type: 'user-message' });
      await new Promise<void>((resolve) => setImmediate(resolve));
      const second = harness.handle('s1', { type: 'user-message' });
      slow.resolve(interviewerReply('Dropped'));
      await Promise.all([first, second]);

      expect(releasedIds()).toEqual(['r1']);
      expect(llm.requests[1]?.messages.at(-1)?.content).toContain('"Linki wygasają po 30 dniach."');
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
});
