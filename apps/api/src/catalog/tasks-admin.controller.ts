import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query, UseGuards } from '@nestjs/common';
import { Roles, RolesGuard } from '../common/roles.guard';
import { CreateTaskDto, ListTasksQuery, UpdateTaskDto } from './tasks-admin.dto';
import type { Page } from '../common/pagination';
import { TasksAdminService, type AdminTaskView } from './tasks-admin.service';
import { NoInput } from '../common/validation';

/**
 * Admin task catalog. Contract: docs/api.md, "Catalog". Spec 002/R3, R6, R7.
 * Every endpoint needs the ADMIN role; a USER gets 403.
 */
@Controller('tasks')
@UseGuards(RolesGuard)
@Roles('ADMIN')
export class TasksAdminController {
  constructor(private readonly tasks: TasksAdminService) {}

  @Get()
  list(@Query() query: ListTasksQuery): Promise<Page<AdminTaskView>> {
    return this.tasks.list(query);
  }

  @Post()
  create(@Body() dto: CreateTaskDto): Promise<AdminTaskView> {
    return this.tasks.create(dto);
  }

  @Put(':id')
  update(@Param('id') id: string, @Body() dto: UpdateTaskDto): Promise<AdminTaskView> {
    return this.tasks.update(id, dto);
  }

  @Delete(':id')
  @NoInput('body', 'query')
  @HttpCode(204)
  archive(@Param('id') id: string): Promise<void> {
    return this.tasks.archive(id);
  }
}
