import { IsIn } from 'class-validator';
import type { Role } from '../generated/prisma/client';

const ROLES: Role[] = ['USER', 'ADMIN'];

/** Body of PUT /api/users/:id/role (spec 002/R8). */
export class ChangeRoleDto {
  @IsIn(ROLES, { message: 'must be USER or ADMIN' })
  role!: Role;
}

