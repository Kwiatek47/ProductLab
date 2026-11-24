import { SYSTEM_DESIGN_PHASE } from '../catalog/definitions';
import { evaluatorReply } from '../llm/fake-llm.client';
import { buildEvaluatorRequest, criterionKeysOf, EvaluationInput, expectedCriteria, parseEvaluatorAnswer } from './evaluator';

const input: EvaluationInput = {
  sessionId: 'session-1',
  language: 'PL',
  level: 'MID',
  task: { title: 'Skracacz linków', text: 'Zaprojektuj serwis skracający linki.', expectedTopics: ['cache', 'baza danych'] },
  requirements: ['Ruch rośnie 10 razy w ciągu tygodnia.'],
  phases: [
    {
      key: 'system_design',
      board: {
        nodes: [
          { id: 'n1', type: 'service', position: { x: 0, y: 0 }, data: { text: 'API' } },
          { id: 'n2', type: 'db', position: { x: 100, y: 0 }, data: { text: 'Postgres' } },
        ],
        edges: [{ id: 'e1', source: 'n1', target: 'n2', label: 'zapisuje' }],
      },
      messages: [
        { role: 'AGENT', text: 'Od czego zaczniesz?' },
        { role: 'USER', text: 'Od API i bazy danych.' },
      ],
    },
  ],
};

const keys = SYSTEM_DESIGN_PHASE.criteria.map((criterion) => criterion.key);
const criteria = expectedCriteria(input);

describe('expectedCriteria (spec 007/R2)', () => {
  it('lists the criteria of the phases that ran, with phase key and Polish name', () => {
    expect(criteria).toEqual([
      { phaseKey: 'system_design', key: 'components_responsibilities', name: 'Komponenty i odpowiedzialności' },
      { phaseKey: 'system_design', key: 'scaling', name: 'Skalowanie' },
      { phaseKey: 'system_design', key: 'requirement_reaction', name: 'Reakcja na nowe wymagania' },
    ]);
  });
});

describe('parseEvaluatorAnswer (spec 007/R3)', () => {
  it('returns the scores with phase key and name, the strengths and the things to improve', () => {
    const answer = parseEvaluatorAnswer(evaluatorReply(keys, [4, 3, 5]), criteria);

    expect(answer?.criteria).toEqual([
      expect.objectContaining({ phaseKey: 'system_design', key: 'components_responsibilities', score: 4 }),
      expect.objectContaining({ key: 'scaling', name: 'Skalowanie', score: 3 }),
      expect.objectContaining({ key: 'requirement_reaction', score: 5 }),
    ]);
    expect(answer?.criteria[0]?.justification).toEqual(expect.any(String));
    expect(answer?.strengths).toHaveLength(3);
    expect(answer?.improvements).toHaveLength(3);
  });

  it('accepts the criteria in any order and returns them in the order of the definitions', () => {
    const answer = parseEvaluatorAnswer(evaluatorReply([...keys].reverse(), [1, 2, 3]), criteria);

    expect(answer?.criteria.map((criterion) => [criterion.key, criterion.score])).toEqual([
      ['components_responsibilities', 3],
      ['scaling', 2],
      ['requirement_reaction', 1],
    ]);
  });

  it.each([
    ['text that is not JSON', 'not json'],
    ['a missing criterion', evaluatorReply(keys.slice(0, 2), [4, 4])],
    ['a criterion that is not expected', evaluatorReply([...keys, 'user_understanding'], [4, 4, 4, 4])],
    ['a score of 0', evaluatorReply(keys, [0, 4, 4])],
    ['a score of 6', evaluatorReply(keys, [6, 4, 4])],
    ['a score that is not an integer', evaluatorReply(keys, [3.5, 4, 4])],
    ['an empty justification', evaluatorReply(keys, [4, 4, 4], { justification: ' ' })],
    ['2 strengths', evaluatorReply(keys, [4, 4, 4], { strengths: ['a', 'b'] })],
    ['4 things to improve', evaluatorReply(keys, [4, 4, 4], { improvements: ['a', 'b', 'c', 'd'] })],
    ['an empty strength', evaluatorReply(keys, [4, 4, 4], { strengths: ['a', '', 'c'] })],
  ])('rejects %s', (_case, raw) => {
    expect(parseEvaluatorAnswer(raw, criteria)).toBeUndefined();
  });
});

describe('criterionKeysOf', () => {
  it('reads the expected criterion keys from the schema of an evaluator request', () => {
    expect(
      criterionKeysOf({
        purpose: 'evaluator',
        language: 'PL',
        messages: [],
        schemaName: 'evaluation',
        schema: { properties: { criteria: { properties: { scaling: {}, components_responsibilities: {} } } } },
      }),
    ).toEqual(['scaling', 'components_responsibilities']);
  });
});

describe('buildEvaluatorRequest (spec 007/R2)', () => {
  const request = buildEvaluatorRequest(input);
  const context = request.messages.map((message) => message.content).join('\n');

  it('is one evaluator call in the session language, with one schema property per expected criterion', () => {
    expect(request).toMatchObject({ purpose: 'evaluator', language: 'PL', schemaName: 'session_evaluation' });
    expect(criterionKeysOf(request)).toEqual(keys);
  });

  it('has the criteria, the phase goal, the task with hidden notes and the released requirements', () => {
    expect(context).toContain('- components_responsibilities: Komponenty i odpowiedzialności');
    expect(context).toContain('- requirement_reaction: Reakcja na nowe wymagania');
    expect(context).toContain(`Phase goal: ${SYSTEM_DESIGN_PHASE.goal}`);
    expect(context).toContain('Task text: Zaprojektuj serwis skracający linki.');
    expect(context).toContain('Expected topics: cache; baza danych.');
    expect(context).toContain('- Ruch rośnie 10 razy w ciągu tygodnia.');
  });

  it('has the final board as text without a change list, and the conversation', () => {
    expect(context).toContain('- service: "API"');
    expect(context).toContain('"API" -> "Postgres" (zapisuje)');
    expect(context).not.toContain('Changes since');
    expect(context).toContain('Interviewer: Od czego zaczniesz?\nCandidate: Od API i bazy danych.');
  });

  it('names the level and the language of the feedback', () => {
    expect(context).toContain('Candidate level: MID.');
    expect(buildEvaluatorRequest({ ...input, language: 'EN' }).messages[0]?.content).toContain('only in English');
  });
});
