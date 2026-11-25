import { Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { CurrentAuth } from '../auth/auth.decorators';
import type { Authenticated } from '../auth/auth.service';
import { EvaluationService, EvaluationView } from './evaluation.service';

/** Contract: docs/api.md, "Sessions and results". Spec 007/R7 and R8. */
@Controller('sessions/:id/evaluation')
export class EvaluationController {
  constructor(private readonly evaluations: EvaluationService) {}

  @Get()
  result(@CurrentAuth() auth: Authenticated, @Param('id') id: string): Promise<EvaluationView> {
    return this.evaluations.resultOf(auth.user.id, id);
  }

  /** Retries a failed evaluation. 202: the evaluation runs in the background. */
  @Post()
  @HttpCode(202)
  retry(@CurrentAuth() auth: Authenticated, @Param('id') id: string): Promise<void> {
    return this.evaluations.retry(auth.user.id, id);
  }
}
