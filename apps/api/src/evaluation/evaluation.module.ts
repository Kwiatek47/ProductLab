import { Module } from '@nestjs/common';
import { SessionsModule } from '../sessions/sessions.module';
import { EvaluationController } from './evaluation.controller';
import { EvaluationService } from './evaluation.service';

/** The evaluation after the session (spec 007, architecture.md "Evaluation"). */
@Module({
  imports: [SessionsModule],
  controllers: [EvaluationController],
  providers: [EvaluationService],
  exports: [EvaluationService],
})
export class EvaluationModule {}
