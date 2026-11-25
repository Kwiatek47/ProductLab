import { Injectable, Logger, NotFoundException, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { Cache } from '../cache/cache';
import { availableTasksCacheKey, CacheGroup, progressCacheKey } from '../cache/cache-keys';
import { findPhase } from '../catalog/definitions';
import { Clock } from '../common/clock';
import { EventBus } from '../events/event-bus';
import type { SessionStatus } from '../generated/prisma/client';
import { EvaluationStarter } from '../harness/evaluation-starter';
import { LlmClient } from '../llm/llm.client';
import { PrismaService } from '../prisma/prisma.service';
import { SessionsService } from '../sessions/sessions.service';
import { buildEvaluatorRequest, EvaluatorAnswer, expectedCriteria, parseEvaluatorAnswer } from './evaluator';
import { overallScore } from './score';

/** The evaluator gets one retry after an invalid answer or a failed call (spec 007/R3). */
const ATTEMPTS = 2;

/** Response of GET /api/sessions/:id/evaluation (spec 007/R7). */
export interface EvaluationView {
  sessionId: string;
  overallScore: number;
  strengths: string[];
  improvements: string[];
  createdAt: string;
  /** Criteria grouped by phase, in the order of the session phases and the definitions. */
  phases: {
    key: string;
    /** Polish name of the phase. */
    name: string;
    criteria: { key: string; name: string; score: number; justification: string }[];
  }[];
}

/**
 * The evaluation after the session (spec 007): one evaluator call in the
 * background, the score calculated by code, the result stored, then
 * COMPLETED or EVALUATION_FAILED with `session:status`.
 * The harness starts it through the EvaluationStarter port.
 */
@Injectable()
export class EvaluationService extends EvaluationStarter implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(EvaluationService.name);
  /** Evaluations that run in this process, by session id. They never reject. */
  private readonly running = new Map<string, Promise<void>>();
  /** Aborted when the app shuts down: running evaluations stop and wait for the next start of the API (spec 007/R10). */
  private readonly shutdown = new AbortController();
  /** The evaluations started again at start, one after the other. Never rejects. */
  private restarting: Promise<void> = Promise.resolve();

  constructor(
    private readonly sessions: SessionsService,
    private readonly llm: LlmClient,
    private readonly prisma: PrismaService,
    private readonly bus: EventBus,
    private readonly clock: Clock,
    private readonly cache: Cache,
  ) {
    super();
  }

  /**
   * Starts again the evaluations that an API restart stopped (spec 007/R10).
   * They run one after the other in the background, so many of them do not hit the rate limit of the provider.
   */
  async onApplicationBootstrap(): Promise<void> {
    const sessionIds = await this.sessions.evaluatingSessionIds();
    this.restarting = (async () => {
      for (const sessionId of sessionIds) {
        this.start(sessionId);
        await this.running.get(sessionId);
      }
    })();
  }

  /**
   * Stops the evaluator calls that run and waits until the evaluations end,
   * so none writes after the database connection closes. A stopped
   * session stays EVALUATING and is evaluated at the next start.
   */
  async onModuleDestroy(): Promise<void> {
    this.shutdown.abort();
    await Promise.all([this.restarting, ...this.running.values()]);
  }

  /** Starts the evaluation in the background and returns at once (spec 007/R1). Once per session at a time. */
  start(sessionId: string): void {
    if (this.shutdown.signal.aborted || this.running.has(sessionId)) return;
    const run = this.evaluate(sessionId).finally(() => this.running.delete(sessionId));
    this.running.set(sessionId, run);
  }

  /**
   * The retry of a failed evaluation (spec 007/R8): EVALUATION_FAILED becomes
   * EVALUATING, `session:status` tells the open session screens, and a new
   * evaluation starts in the background. 409 for another status, 404 for
   * another user's session. The result goes through `saveResult` like the first one.
   * During a shutdown the session stays EVALUATING and is evaluated at the next start (R10).
   */
  async retry(userId: string, sessionId: string): Promise<void> {
    await this.sessions.retryEvaluation(userId, sessionId);
    this.bus.publish(sessionId, { type: 'session:status', payload: { status: 'EVALUATING' } });
    this.start(sessionId);
  }

  /**
   * Evaluates an EVALUATING session now: one call, one retry (spec 007/R2,
   * R3), then COMPLETED with the result (R5) or EVALUATION_FAILED (R6).
   * Does nothing for any other status, so an ABANDONED session is never
   * evaluated (R9). A session deleted meanwhile keeps no result.
   * An unexpected error also gives EVALUATION_FAILED, so the user is never
   * left waiting; the retry (`retry`, POST /api/sessions/:id/evaluation) can start it again. Never rejects.
   */
  async evaluate(sessionId: string): Promise<void> {
    let status: SessionStatus | undefined;
    try {
      status = await this.runEvaluator(sessionId);
    } catch (error) {
      if (this.shutdown.signal.aborted) return;
      this.logger.error(`Evaluation of session ${sessionId} failed: ${error instanceof Error ? error.stack : String(error)}`);
      status = await this.markFailed(sessionId).catch((markError: unknown) => {
        this.logger.error(`Session ${sessionId} stays EVALUATING: ${markError instanceof Error ? markError.message : String(markError)}`);
        return undefined;
      });
    }
    if (status) this.bus.publish(sessionId, { type: 'session:status', payload: { status } });
  }

  /** The new status, or undefined when nothing changed (another status, a deleted session, or a shutdown). */
  private async runEvaluator(sessionId: string): Promise<SessionStatus | undefined> {
    const input = await this.sessions.evaluationInput(sessionId);
    if (!input) return undefined;
    const criteria = expectedCriteria(input);
    // No phase ran, so there is nothing to score. It cannot happen for a session that ended normally.
    if (criteria.length === 0) throw new Error('The session has no phase that ran');
    const request = buildEvaluatorRequest(input);

    let answer: EvaluatorAnswer | undefined;
    for (let attempt = 1; attempt <= ATTEMPTS && !answer; attempt += 1) {
      const raw = await this.llm.complete(request, this.shutdown.signal).catch((error: unknown) => {
        // Only the error message: it never holds the key or the conversation.
        if (!this.shutdown.signal.aborted) {
          this.logger.warn(`Evaluator call ${attempt} for session ${sessionId} failed: ${error instanceof Error ? error.message : String(error)}`);
        }
        return undefined;
      });
      if (this.shutdown.signal.aborted) return undefined;
      if (raw === undefined) continue;
      answer = parseEvaluatorAnswer(raw, criteria);
      if (!answer) this.logger.warn(`Evaluator answer ${attempt} for session ${sessionId} does not match the schema`);
    }
    return answer ? this.saveResult(sessionId, answer) : this.markFailed(sessionId);
  }

  /** The result of an own COMPLETED session (spec 007/R7). 404 for any other session. */
  async resultOf(userId: string, sessionId: string): Promise<EvaluationView> {
    const evaluation = await this.prisma.evaluation.findFirst({
      where: { sessionId, session: { userId, status: 'COMPLETED' } },
      include: {
        criterionScores: { orderBy: { order: 'asc' } },
        session: { select: { phases: { select: { phaseKey: true }, orderBy: { order: 'asc' } } } },
      },
    });
    if (!evaluation) throw new NotFoundException('Evaluation not found');
    const phaseKeys = evaluation.session.phases
      .map((phase) => phase.phaseKey)
      .filter((key) => evaluation.criterionScores.some((score) => score.phaseKey === key));
    return {
      sessionId,
      overallScore: evaluation.overallScore,
      strengths: evaluation.strengths,
      improvements: evaluation.improvements,
      createdAt: evaluation.createdAt.toISOString(),
      phases: phaseKeys.map((key) => ({
        key,
        name: findPhase(key)?.name ?? key,
        criteria: evaluation.criterionScores
          .filter((score) => score.phaseKey === key)
          .map((score) => ({
            key: score.criterionKey,
            name: score.criterionName,
            score: score.score,
            justification: score.justification,
          })),
      })),
    };
  }

  /**
   * Stores the result and sets COMPLETED, only while the session is still EVALUATING.
   * Then deletes the user's progress and available task entries and the admin task lists,
   * which show the average score (spec 008/R5, 002/R9).
   */
  private async saveResult(sessionId: string, answer: EvaluatorAnswer): Promise<'COMPLETED' | undefined> {
    const userId = await this.prisma.$transaction(async (tx) => {
      // The row lock orders this write against a parallel evaluation and an account delete.
      const rows = await tx.$queryRaw<{ status: string; userId: string }[]>`SELECT status, "userId" FROM "Session" WHERE id = ${sessionId} FOR UPDATE`;
      const row = rows[0];
      if (row?.status !== 'EVALUATING') return undefined;
      await tx.evaluation.create({
        data: {
          sessionId,
          overallScore: overallScore(answer.criteria.map((criterion) => criterion.score)),
          strengths: answer.strengths,
          improvements: answer.improvements,
          createdAt: new Date(this.clock.now()),
          criterionScores: {
            create: answer.criteria.map((criterion, order) => ({
              order,
              phaseKey: criterion.phaseKey,
              criterionKey: criterion.key,
              criterionName: criterion.name,
              score: criterion.score,
              justification: criterion.justification,
            })),
          },
        },
      });
      await tx.session.update({ where: { id: sessionId }, data: { status: 'COMPLETED' } });
      return row.userId;
    });
    if (userId === undefined) return undefined;
    // The result is stored: a cache error must not turn it into EVALUATION_FAILED. The entry expires in 10 minutes anyway.
    await Promise.all([
      this.cache.delete(progressCacheKey(userId), availableTasksCacheKey(userId)),
      this.cache.deleteGroup(CacheGroup.adminTasks),
    ]).catch((error: unknown) => {
      this.logger.error(`Cache of user ${userId} not deleted: ${error instanceof Error ? error.message : String(error)}`);
    });
    return 'COMPLETED';
  }

  /** Sets EVALUATION_FAILED, only while the session is still EVALUATING. Conversation and boards stay (spec 007/R6). */
  private async markFailed(sessionId: string): Promise<'EVALUATION_FAILED' | undefined> {
    const { count } = await this.prisma.session.updateMany({
      where: { id: sessionId, status: 'EVALUATING' },
      data: { status: 'EVALUATION_FAILED' },
    });
    return count > 0 ? 'EVALUATION_FAILED' : undefined;
  }
}
