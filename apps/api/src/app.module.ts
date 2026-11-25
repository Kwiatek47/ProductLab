import { Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module';
import { CacheModule } from './cache/cache.module';
import { CatalogModule } from './catalog/catalog.module';
import { CommonModule } from './common/common.module';
import { EventsModule } from './events/events.module';
import { HarnessModule } from './harness/harness.module';
import { HealthModule } from './health/health.module';
import { LlmModule } from './llm/llm.module';
import { PrismaModule } from './prisma/prisma.module';
import { ProgressModule } from './progress/progress.module';
import { RealtimeModule } from './realtime/realtime.module';
import { RedisModule } from './redis/redis.module';
import { SessionsModule } from './sessions/sessions.module';
import { AccountModule } from './account/account.module';
import { UsersModule } from './users/users.module';
import { VoiceModule } from './voice/voice.module';

@Module({
  imports: [
    CommonModule,
    PrismaModule,
    RedisModule,
    CacheModule,
    EventsModule,
    LlmModule,
    VoiceModule,
    UsersModule,
    AuthModule,
    AccountModule,
    CatalogModule,
    SessionsModule,
    HarnessModule,
    RealtimeModule,
    HealthModule,
    ProgressModule,
  ],
})
export class AppModule {}
