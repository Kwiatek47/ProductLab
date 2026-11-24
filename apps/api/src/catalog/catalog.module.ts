import { Module } from '@nestjs/common';
import { AvailableTasksController } from './available-tasks.controller';
import { AvailableTasksService } from './available-tasks.service';
import { CatalogController } from './catalog.controller';
import { CatalogService } from './catalog.service';

@Module({
  controllers: [CatalogController, AvailableTasksController],
  providers: [CatalogService, AvailableTasksService],
  exports: [CatalogService],
})
export class CatalogModule {}
