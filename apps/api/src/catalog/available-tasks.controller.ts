import { Controller, Get, Query } from '@nestjs/common';
import { CurrentAuth } from '../auth/auth.decorators';
import type { Authenticated } from '../auth/auth.service';
import type { Page } from '../common/pagination';
import { createValidationPipe } from '../common/validation';
import { AvailableTasksQuery } from './available-tasks.dto';
import { AvailableTask, AvailableTasksService } from './available-tasks.service';

/** Contract: docs/api.md, "Catalog". Spec 002/R5. */
@Controller('tasks')
export class AvailableTasksController {
  constructor(private readonly availableTasks: AvailableTasksService) {}

  @Get('available')
  list(
    @CurrentAuth() auth: Authenticated,
    @Query(createValidationPipe({ transform: true })) query: AvailableTasksQuery,
  ): Promise<Page<AvailableTask>> {
    return this.availableTasks.list(auth.user.id, query);
  }
}
