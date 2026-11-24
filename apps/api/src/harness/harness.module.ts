import { Module } from '@nestjs/common';
import { SessionsModule } from '../sessions/sessions.module';
import { SessionsService } from '../sessions/sessions.service';
import { HarnessService } from './harness.service';
import { InterviewSessions } from './interview-sessions';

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
  ],
  exports: [HarnessService],
})
export class HarnessModule {}
