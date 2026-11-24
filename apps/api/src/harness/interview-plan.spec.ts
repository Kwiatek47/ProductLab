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

  it('says that the phase time is up when it has passed', () => {
    const hint = interviewHint({ ...base, trigger: 'user-message', now: start + 16 * minute });

    expect(hint).toContain('The phase time is up');
    expect(hint).not.toContain('minutes left in the phase');
  });
});

describe('isOwnInitiative', () => {
  it('is false for the turns the user causes: the start and a user message', () => {
    expect(isOwnInitiative('start')).toBe(false);
    expect(isOwnInitiative('user-message')).toBe(false);
  });
});
