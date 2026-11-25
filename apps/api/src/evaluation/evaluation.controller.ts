import { Controller, Get, Param } from '@nestjs/common';
import { CurrentAuth } from '../auth/auth.decorators';
import type { Authenticated } from '../auth/auth.service';
import { EvaluationService, EvaluationView } from './evaluation.service';

/** Contract: docs/api.md, "Sessions and results". Spec 007/R7. The retry (POST) comes with T16. */
@Controller('sessions/:id/evaluation')
export class EvaluationController {
  constructor(private readonly evaluations: EvaluationService) {}

  @Get()
  result(@CurrentAuth() auth: Authenticated, @Param('id') id: string): Promise<EvaluationView> {
    return this.evaluations.resultOf(auth.user.id, id);
  }
}
