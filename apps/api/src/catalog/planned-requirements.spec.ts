import { Random } from '../common/random';
import { choosePlannedRequirements } from './planned-requirements';

/** Returns the given numbers in order, then repeats the last one. */
class SequenceRandom extends Random {
  private index = 0;

  constructor(private readonly values: number[]) {
    super();
  }

  next(): number {
    const value = this.values[Math.min(this.index, this.values.length - 1)] ?? 0;
    this.index += 1;
    return value;
  }
}

const planned = ['A', 'B', 'C', 'D'];

describe('choosePlannedRequirements', () => {
  it('picks one requirement when the first draw is below one half', () => {
    expect(choosePlannedRequirements(planned, new SequenceRandom([0.2, 0.5]))).toEqual(['C']);
  });

  it('picks two different requirements when the first draw is one half or more', () => {
    expect(choosePlannedRequirements(planned, new SequenceRandom([0.7, 0.99, 0.99]))).toEqual(['D', 'C']);
  });

  it('never picks the same requirement twice', () => {
    expect(choosePlannedRequirements(['A', 'B'], new SequenceRandom([0.9, 0]))).toEqual(['A', 'B']);
  });

  it('picks the only requirement of a task with one, and none of a task without any', () => {
    expect(choosePlannedRequirements(['A'], new SequenceRandom([0.9]))).toEqual(['A']);
    expect(choosePlannedRequirements([], new SequenceRandom([0.9]))).toEqual([]);
  });
});
