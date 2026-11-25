import { Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { CurrentAuth } from '../auth/auth.decorators';
import type { Authenticated } from '../auth/auth.service';
import { NoInput } from '../common/validation';
import { EvaluationService, EvaluationView } from './evaluation.service';

/** Contract: docs/api.md, "Sessions and results". Spec 007/R7 and R8. */
@Controller('sessions/:id/evaluation')
export class EvaluationController {
  constructor(private readonly evaluations: EvaluationService) {}

  @Get()
  @NoInput('query')
  result(@CurrentAuth() auth: Authenticated, @Param('id') id: string): Promise<EvaluationView> {
    return this.evaluations.resultOf(auth.user.id, id);
  }

  /** Retries a failed evaluation. 202: the evaluation runs in the background. */
  @Post()
  @HttpCode(202)
  @NoInput('body', 'query')
  retry(@CurrentAuth() auth: Authenticated, @Param('id') id: string): Promise<void> {
    return this.evaluations.retry(auth.user.id, id);
  }
}
