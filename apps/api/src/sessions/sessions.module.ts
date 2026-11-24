import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module';
import { BoardsService } from './boards.service';
import { LiveBoardStore } from './live-board.store';
import { RedisSessionStateStore, SessionStateStore } from './session-state.store';
import { SessionsController } from './sessions.controller';
import { SessionsService } from './sessions.service';

@Module({
  imports: [CatalogModule],
  controllers: [SessionsController],
  providers: [
    SessionsService,
    { provide: SessionStateStore, useClass: RedisSessionStateStore },
    LiveBoardStore,
    BoardsService,
  ],
  exports: [SessionsService, BoardsService],
})
export class SessionsModule {}
