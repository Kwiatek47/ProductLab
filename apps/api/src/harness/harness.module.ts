import { Module } from '@nestjs/common';
import { SessionsModule } from '../sessions/sessions.module';
import { SessionsService } from '../sessions/sessions.service';
import { EvaluationStarter, PendingEvaluationStarter } from './evaluation-starter';
import { HarnessService } from './harness.service';
import { InterviewSessions } from './interview-sessions';
import { SessionClock } from './session-clock';
import { SessionLifecycle } from './session-lifecycle';

@Module({
  imports: [SessionsModule],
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
    // T12 replaces it with the evaluation service.
    { provide: EvaluationStarter, useClass: PendingEvaluationStarter },
  ],
  exports: [HarnessService, SessionClock],
})
export class HarnessModule {}
