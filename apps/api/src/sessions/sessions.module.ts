import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module';
import { CoveredTopicsStore, RedisCoveredTopicsStore } from './covered-topics.store';
import { RedisSessionStateStore, SessionStateStore } from './session-state.store';
import { SessionsController } from './sessions.controller';
import { SessionsService } from './sessions.service';

@Module({
  imports: [CatalogModule],
  controllers: [SessionsController],
  providers: [
    SessionsService,
    { provide: SessionStateStore, useClass: RedisSessionStateStore },
    { provide: CoveredTopicsStore, useClass: RedisCoveredTopicsStore },
  ],
  exports: [SessionsService],
})
export class SessionsModule {}
