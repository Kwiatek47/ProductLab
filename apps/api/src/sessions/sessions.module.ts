import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module';
import { CoveredTopicsStore, RedisCoveredTopicsStore } from './covered-topics.store';
import { BoardsService } from './boards.service';
import { LiveBoardStore } from './live-board.store';
import { SessionListService } from './session-list.service';
import { RedisSessionStateStore, SessionStateStore } from './session-state.store';
import { SessionsController } from './sessions.controller';
import { SessionsService } from './sessions.service';

@Module({
  imports: [CatalogModule],
  controllers: [SessionsController],
  providers: [
    SessionsService,
    SessionListService,
    { provide: SessionStateStore, useClass: RedisSessionStateStore },
    { provide: CoveredTopicsStore, useClass: RedisCoveredTopicsStore },
    LiveBoardStore,
    BoardsService,
  ],
  exports: [SessionsService, BoardsService],
})
export class SessionsModule {}
