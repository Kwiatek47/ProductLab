import { Random } from '../common/random';

/**
 * Picks 1 or 2 of the task's planned requirements at random (spec 003/R4).
 * The first draw decides the count, the next draws pick different requirements.
 * A task with fewer requirements gives all of them.
 */
export function choosePlannedRequirements(planned: readonly string[], random: Random): string[] {
  const count = Math.min(planned.length, random.next() < 0.5 ? 1 : 2);
  const left = [...planned];
  const chosen: string[] = [];
  while (chosen.length < count) {
    const item = random.pick(left);
    left.splice(left.indexOf(item), 1);
    chosen.push(item);
  }
  return chosen;
}
