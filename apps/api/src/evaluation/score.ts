/**
 * The overall score from 0 to 100 (product.md, "Result"; spec 007/R4):
 * `round((s - 1) / 4 * 100)`, where `s` is the average of the criterion
 * scores (1 to 5). Every criterion has the same weight.
 */
export function overallScore(scores: readonly number[]): number {
  if (scores.length === 0) throw new Error('An overall score needs at least one criterion score');
  const average = scores.reduce((sum, score) => sum + score, 0) / scores.length;
  return Math.round(((average - 1) / 4) * 100);
}
