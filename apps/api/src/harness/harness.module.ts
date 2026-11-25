import { Module } from '@nestjs/common';
import { EvaluationModule } from '../evaluation/evaluation.module';
import { EvaluationService } from '../evaluation/evaluation.service';
import { SessionsModule } from '../sessions/sessions.module';
import { SessionsService } from '../sessions/sessions.service';
import { EvaluationStarter } from './evaluation-starter';
import { HarnessService } from './harness.service';
import { InterviewSessions } from './interview-sessions';
import { SessionClock } from './session-clock';
import { SessionLifecycle } from './session-lifecycle';

@Module({
  imports: [SessionsModule, EvaluationModule],
  providers: [
    HarnessService,
    {
      provide: InterviewSessions,
      // Typed factory: the compiler checks that SessionsService fits the port.
      useFactory: (sessions: SessionsService): InterviewSessions => sessions,
      inject: [SessionsService],
    },
    SessionClock,
    {
      provide: SessionLifecycle,
      useFactory: (sessions: SessionsService): SessionLifecycle => sessions,
      inject: [SessionsService],
    },
    // The harness starts the evaluation after the end (architecture.md, "Harness -> Evaluation").
    { provide: EvaluationStarter, useExisting: EvaluationService },
  ],
  exports: [HarnessService, SessionClock],
})
export class HarnessModule {}
