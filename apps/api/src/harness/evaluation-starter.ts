import { Logger } from '@nestjs/common';

/**
 * Starts the background evaluation of a session that ended with status
 * EVALUATING (spec 007, architecture.md "Harness -> Evaluation").
 * Must return at once: the evaluation runs in the background.
 */
export abstract class EvaluationStarter {
  abstract start(sessionId: string): void;
}

/**
 * Placeholder until T12 builds the evaluator: the session stays EVALUATING.
 * T12 replaces the provider in HarnessModule.
 */
export class PendingEvaluationStarter extends EvaluationStarter {
  private readonly logger = new Logger('Evaluation');

  start(sessionId: string): void {
    this.logger.log(`Session ${sessionId} waits for the evaluation, which is not built yet (T12)`);
  }
}
