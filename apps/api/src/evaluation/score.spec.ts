import { overallScore } from './score';

describe('overallScore (spec 007/R4)', () => {
  it('gives 66 for the scores 4, 4, 3, 4, 3, 3, 4, 4 (007/A3)', () => {
    expect(overallScore([4, 4, 3, 4, 3, 3, 4, 4])).toBe(66);
  });

  it('gives 0 when every criterion has 1 and 100 when every criterion has 5', () => {
    expect(overallScore([1, 1, 1])).toBe(0);
    expect(overallScore([5, 5, 5])).toBe(100);
  });

  it('rounds half up: the average 3.5 gives 63', () => {
    expect(overallScore([3, 4])).toBe(63);
  });
});
