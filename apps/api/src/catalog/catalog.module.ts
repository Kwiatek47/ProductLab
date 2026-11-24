import { Module } from '@nestjs/common';
import { AvailableTasksController } from './available-tasks.controller';
import { AvailableTasksService } from './available-tasks.service';
import { CatalogController } from './catalog.controller';
import { CatalogService } from './catalog.service';
import { TasksAdminController } from './tasks-admin.controller';
import { TasksAdminService } from './tasks-admin.service';

@Module({
  controllers: [CatalogController, AvailableTasksController, TasksAdminController],
  providers: [CatalogService, AvailableTasksService, TasksAdminService],
  exports: [CatalogService],
})
export class CatalogModule {}
