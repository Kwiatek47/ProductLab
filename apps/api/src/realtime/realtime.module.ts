import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { HarnessModule } from '../harness/harness.module';
import { SessionsModule } from '../sessions/sessions.module';
import { RealtimeGateway } from './realtime.gateway';

@Module({
  imports: [AuthModule, SessionsModule, HarnessModule],
  providers: [RealtimeGateway],
})
export class RealtimeModule {}
