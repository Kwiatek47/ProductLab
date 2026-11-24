/**
 * Source of random numbers. Inject it instead of calling Math.random(),
 * so tests can fix the draw (spec 003/R8).
 */
export abstract class Random {
  /** A number in [0, 1). */
  abstract next(): number;

  /** One item of a non-empty list. */
  pick<T>(items: readonly T[]): T {
    if (items.length === 0) throw new Error('Cannot pick from an empty list');
    const index = Math.min(Math.floor(this.next() * items.length), items.length - 1);
    return items[index] as T;
  }
}

export class MathRandom extends Random {
  next(): number {
    return Math.random();
  }
}
