import { SYSTEM_DESIGN_PHASE } from '../catalog/definitions';
import { interviewHint } from './interview-plan';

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

  it('on a board change, asks to react to the change only when it is worth a question', () => {
    const hint = interviewHint({ ...base, trigger: 'board-change', now: start + minute });

    expect(hint).toContain('changed the board');
    expect(hint).toContain('empty "say"');
    expect(hint).toContain('14 minutes left in the phase');
  });
});
