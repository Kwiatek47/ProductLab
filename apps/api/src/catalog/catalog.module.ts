import { Module } from '@nestjs/common';
import { CatalogController } from './catalog.controller';
import { CatalogService } from './catalog.service';
import { TasksAdminController } from './tasks-admin.controller';
import { TasksAdminService } from './tasks-admin.service';

@Module({
  controllers: [CatalogController, TasksAdminController],
  providers: [CatalogService, TasksAdminService],
  exports: [CatalogService],
})
export class CatalogModule {}
