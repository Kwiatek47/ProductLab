import { dueRequirement, PlannedRequirement } from './requirement-release';

const start = Date.parse('2026-11-24T10:00:00Z');
const minute = 60_000;
/** A 15 minute session: thresholds at 5 and 10 minutes for 2 requirements. */
const deadlineAt = start + 15 * minute;

function requirements(released: boolean[]): PlannedRequirement[] {
  return released.map((isReleased, index) => ({ id: `r${index + 1}`, text: `Requirement ${index + 1}`, released: isReleased }));
}

describe('dueRequirement', () => {
  const base = { startedAt: start, deadlineAt, userMessages: 2 };

  it('releases nothing before 1/3 of the session time with 2 requirements', () => {
    expect(dueRequirement({ ...base, now: start + 5 * minute - 1, requirements: requirements([false, false]) })).toBeUndefined();
  });

  it('releases the first requirement at 1/3 of the session time with 2 requirements', () => {
    expect(dueRequirement({ ...base, now: start + 5 * minute, requirements: requirements([false, false]) })).toEqual({
      id: 'r1',
      text: 'Requirement 1',
    });
  });

  it('releases the second requirement only at 2/3 of the session time', () => {
    const list = requirements([true, false]);

    expect(dueRequirement({ ...base, now: start + 10 * minute - 1, requirements: list })).toBeUndefined();
    expect(dueRequirement({ ...base, now: start + 10 * minute, requirements: list })?.id).toBe('r2');
  });

  it('releases a single requirement at half of the session time', () => {
    const list = requirements([false]);

    expect(dueRequirement({ ...base, now: start + 7.5 * minute - 1, requirements: list })).toBeUndefined();
    expect(dueRequirement({ ...base, now: start + 7.5 * minute, requirements: list })?.id).toBe('r1');
  });

  it('releases one requirement per turn even when both thresholds have passed', () => {
    expect(dueRequirement({ ...base, now: start + 12 * minute, requirements: requirements([false, false]) })?.id).toBe('r1');
  });

  it('waits until the user sent at least 2 messages', () => {
    const input = { ...base, now: start + 12 * minute, requirements: requirements([false, false]) };

    expect(dueRequirement({ ...input, userMessages: 1 })).toBeUndefined();
    expect(dueRequirement({ ...input, userMessages: 2 })?.id).toBe('r1');
  });

  it('releases nothing when all requirements are released or the session has none', () => {
    expect(dueRequirement({ ...base, now: deadlineAt, requirements: requirements([true, true]) })).toBeUndefined();
    expect(dueRequirement({ ...base, now: deadlineAt, requirements: [] })).toBeUndefined();
  });
});
