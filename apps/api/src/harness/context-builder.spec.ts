import { SYSTEM_DESIGN_PHASE } from '../catalog/definitions';
import { buildInterviewerRequest } from './context-builder';
import { INTERVIEWER_ANSWER_SCHEMA } from './interviewer';
import { TurnData } from './interview-sessions';

const turn: TurnData = {
  sessionId: 's1',
  status: 'IN_PROGRESS',
  language: 'EN',
  level: 'SENIOR',
  liveNotes: true,
  task: {
    title: 'Team chat',
    text: 'Design a chat for companies.',
    expectedTopics: ['real-time delivery', 'fan-out to channel members'],
  },
  phase: { id: 'p1', key: 'system_design' },
  startedAt: 0,
  phaseEndsAt: 0,
  deadlineAt: 0,
  requirements: [],
  coveredTopics: [],
  board: { nodes: [], edges: [] },
  messages: [
    { role: 'AGENT', text: 'What are the main components?' },
    { role: 'USER', text: 'A gateway and a message service.' },
  ],
};

function allText(request: ReturnType<typeof buildInterviewerRequest>): string {
  return request.messages.map((message) => message.content).join('\n');
}

describe('buildInterviewerRequest', () => {
  it('asks the interviewer with the answer schema', () => {
    const request = buildInterviewerRequest(turn, SYSTEM_DESIGN_PHASE, 'hint', 'The board is empty.');

    expect(request.purpose).toBe('interviewer');
    expect(request.schema).toBe(INTERVIEWER_ANSWER_SCHEMA);
    expect(request.messages[0]?.role).toBe('system');
  });

  it('contains the phase definition: name, goal, prompt part and criterion keys', () => {
    const text = allText(buildInterviewerRequest(turn, SYSTEM_DESIGN_PHASE, 'hint', 'The board is empty.'));

    expect(text).toContain(SYSTEM_DESIGN_PHASE.name);
    expect(text).toContain(SYSTEM_DESIGN_PHASE.goal);
    expect(text).toContain(SYSTEM_DESIGN_PHASE.promptPart);
    for (const criterion of SYSTEM_DESIGN_PHASE.criteria) expect(text).toContain(criterion.key);
  });

  it('contains the task with its hidden notes, the level and the language', () => {
    const text = allText(buildInterviewerRequest(turn, SYSTEM_DESIGN_PHASE, 'hint', 'The board is empty.'));

    expect(text).toContain('Team chat');
    expect(text).toContain('Design a chat for companies.');
    expect(text).toContain('real-time delivery');
    expect(text).toContain('fan-out to channel members');
    expect(text).toContain('Level: SENIOR');
    expect(text).toContain('Speak English');
  });

  it('asks for Polish when the session language is PL', () => {
    const text = allText(buildInterviewerRequest({ ...turn, language: 'PL' }, SYSTEM_DESIGN_PHASE, 'hint', 'The board is empty.'));

    expect(text).toContain('Speak Polish');
  });

  it('contains the conversation in order and the plan hint at the end', () => {
    const request = buildInterviewerRequest(turn, SYSTEM_DESIGN_PHASE, 'Ask about scaling.', 'The board is empty.');
    const last = request.messages[request.messages.length - 1]?.content ?? '';

    expect(last).toMatch(/Interviewer: What are the main components\?\s+User: A gateway and a message service\./);
    expect(last).toContain('Ask about scaling.');
  });

  it('asks for no live notes when live notes are off', () => {
    const text = allText(buildInterviewerRequest({ ...turn, liveNotes: false }, SYSTEM_DESIGN_PHASE, 'hint', 'The board is empty.'));

    expect(text).toContain('Return an empty notes list');
  });

  it('contains the current board as text before the conversation (spec 005/R8)', () => {
    const boardText = 'Elements by type:\n- service: "API"\nChanges since your last turn:\n- added service "API"';
    const request = buildInterviewerRequest(turn, SYSTEM_DESIGN_PHASE, 'hint', boardText);
    const last = request.messages[request.messages.length - 1]?.content ?? '';

    expect(last).toContain(`Current board of the candidate:\n${boardText}\n\nConversation so far:`);
  });
});
