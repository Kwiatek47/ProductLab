import { SYSTEM_DESIGN_PHASE } from '../catalog/definitions';
import { interviewHint, isOwnInitiative } from './interview-plan';

const start = Date.parse('2026-11-24T10:00:00Z');
const minute = 60_000;

describe('interviewHint', () => {
  const base = {
    phase: SYSTEM_DESIGN_PHASE,
    phaseEndsAt: start + 15 * minute,
    deadlineAt: start + 15 * minute,
  };

  it('asks for a greeting and the first question on the first turn, with the full phase time', () => {
    const hint = interviewHint({ ...base, trigger: 'start', now: start });

    expect(hint).toContain('first question');
    expect(hint).toContain('Phase: Projekt systemu');
    expect(hint).toContain('15 minutes left in the phase');
  });

  it('asks to react to the last user message and gives the minutes left, rounded up', () => {
    const hint = interviewHint({ ...base, trigger: 'user-message', now: start + 4.5 * minute });

    expect(hint).toContain('last user message');
    expect(hint).toContain('11 minutes left in the phase');
    expect(hint).toContain('11 minutes left in the session');
  });

  it('tells the interviewer to request the next phase when the candidate says they are done (T24)', () => {
    const hint = interviewHint({ ...base, trigger: 'user-message', now: start, nextPhase: 'Projekt interfejsu' });

    expect(hint).toContain('If the candidate says they are done with this phase or asks to move on');
    expect(hint).toContain('set "requestPhaseChange" to true');
    expect(hint).toContain('Projekt interfejsu');
    expect(hint).toContain('button on the screen');
  });

  it('in a phase without a next phase, tells the interviewer to point to the end button instead (T24)', () => {
    const hint = interviewHint({ ...base, trigger: 'user-message', now: start });

    expect(hint).not.toContain('requestPhaseChange');
    expect(hint).toContain('If the candidate says they are done');
    expect(hint).toContain('"Zakończ"');
  });

  it('on silence, asks for a new, narrower question and forbids repeating the last one (T24)', () => {
    const hint = interviewHint({ ...base, trigger: 'silence', now: start + minute });

    expect(hint).toContain('Do not repeat your last question');
  });

  it('says that the phase time is up when it has passed', () => {
    const hint = interviewHint({ ...base, trigger: 'user-message', now: start + 16 * minute });

    expect(hint).toContain('The phase time is up');
    expect(hint).not.toContain('minutes left in the phase');
  });

  it('asks to give a new requirement and to say that it is in the list, after reacting to the user', () => {
    const hint = interviewHint({
      ...base,
      trigger: 'user-message',
      now: start + 6 * minute,
      newRequirement: 'Links expire after 30 days.',
      uncoveredTopics: ['cache'],
    });

    expect(hint).toContain('last user message');
    expect(hint).toContain('"Links expire after 30 days."');
    expect(hint).toContain('in the list next to the board');
    expect(hint).not.toContain('cache');
  });

  it('names the expected topics not covered yet when no requirement is due', () => {
    const hint = interviewHint({
      ...base,
      trigger: 'user-message',
      now: start + 6 * minute,
      uncoveredTopics: ['cache', 'database for the mapping'],
    });

    expect(hint).toContain('Topics not covered yet: cache; database for the mapping.');
  });

  it('says that all expected topics are covered when none is left', () => {
    const hint = interviewHint({ ...base, trigger: 'user-message', now: start + 6 * minute, uncoveredTopics: [] });

    expect(hint).toContain('All expected topics are covered');
  });

  it('on a board change, asks to react to the change only when it is worth a question', () => {
    const hint = interviewHint({ ...base, trigger: 'board-change', now: start + minute });

    expect(hint).toContain('changed the board');
    expect(hint).toContain('empty "say"');
    expect(hint).toContain('14 minutes left in the phase');
  });

  it('on a board change with a new requirement, does not allow an empty "say"', () => {
    const hint = interviewHint({
      ...base,
      trigger: 'board-change',
      now: start + 6 * minute,
      newRequirement: 'Links expire after 30 days.',
    });

    expect(hint).toContain('changed the board');
    expect(hint).not.toContain('empty "say"');
    expect(hint).toContain('"Links expire after 30 days."');
  });
});

describe('isOwnInitiative', () => {
  it('is false for the turns the user causes: the start and a user message', () => {
    expect(isOwnInitiative('start')).toBe(false);
    expect(isOwnInitiative('user-message')).toBe(false);
  });
});
