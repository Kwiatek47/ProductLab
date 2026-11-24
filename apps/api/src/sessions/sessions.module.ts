import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module';
import { SessionListService } from './session-list.service';
import { RedisSessionStateStore, SessionStateStore } from './session-state.store';
import { SessionsController } from './sessions.controller';
import { SessionsService } from './sessions.service';

@Module({
  imports: [CatalogModule],
  controllers: [SessionsController],
  providers: [SessionsService, SessionListService, { provide: SessionStateStore, useClass: RedisSessionStateStore }],
  exports: [SessionsService],
})
export class SessionsModule {}
