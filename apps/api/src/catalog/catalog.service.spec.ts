import { Random } from '../common/random';
import { chooseTask } from './catalog.service';

class FixedRandom extends Random {
  constructor(private readonly value: number) {
    super();
  }

  next(): number {
    return this.value;
  }
}

describe('chooseTask', () => {
  const a = { id: 'A' };
  const b = { id: 'B' };
  const c = { id: 'C' };

  it('returns the unsolved task B when task A is solved, for any random value', () => {
    for (const value of [0, 0.5, 0.999]) {
      expect(chooseTask([a, b], new Set(['A']), new FixedRandom(value))).toBe(b);
    }
  });

  it('draws among the unsolved tasks with the random source', () => {
    expect(chooseTask([a, b, c], new Set(['A']), new FixedRandom(0))).toBe(b);
    expect(chooseTask([a, b, c], new Set(['A']), new FixedRandom(0.9))).toBe(c);
  });

  it('draws among all tasks when every task is solved', () => {
    expect(chooseTask([a, b], new Set(['A', 'B']), new FixedRandom(0))).toBe(a);
    expect(chooseTask([a, b], new Set(['A', 'B']), new FixedRandom(0.9))).toBe(b);
  });
});
