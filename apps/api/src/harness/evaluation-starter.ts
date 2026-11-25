/**
 * Starts the background evaluation of a session that ended with status
 * EVALUATING (spec 007, architecture.md "Harness -> Evaluation").
 * Must return at once: the evaluation runs in the background.
 * EvaluationService (src/evaluation) implements it.
 */
export abstract class EvaluationStarter {
  abstract start(sessionId: string): void;
}
