import { Body, Controller, Get, Param, Put, Query, UseGuards } from '@nestjs/common';
import { CurrentAuth } from '../auth/auth.decorators';
import type { Authenticated } from '../auth/auth.service';
import { type Page, PageQuery } from '../common/pagination';
import { Roles, RolesGuard } from '../common/roles.guard';
import { createValidationPipe } from '../common/validation';
import { ChangeRoleDto } from './users-admin.dto';
import { type AdminUserView, UsersService } from './users.service';

/**
 * Admin user list and role changes. Contract: docs/api.md, "Account".
 * Spec 002/R8. Every endpoint needs the ADMIN role; a USER gets 403.
 */
@Controller('users')
@UseGuards(RolesGuard)
@Roles('ADMIN')
export class UsersAdminController {
  constructor(private readonly users: UsersService) {}

  /** Query: only `page` and `limit`. */
  @Get()
  list(@Query(createValidationPipe({ transform: true })) query: PageQuery): Promise<Page<AdminUserView>> {
    return this.users.list(query);
  }

  @Put(':id/role')
  changeRole(
    @CurrentAuth() auth: Authenticated,
    @Param('id') id: string,
    @Body() dto: ChangeRoleDto,
  ): Promise<AdminUserView> {
    return this.users.changeRole(auth.user.id, id, dto.role);
  }
}
