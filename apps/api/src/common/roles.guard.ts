import { CanActivate, ExecutionContext, ForbiddenException, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { AuthenticatedRequest } from '../auth/auth.decorators';
import type { Role } from '../generated/prisma/client';

const ROLES = 'roles';

/** The roles that may use an endpoint or every endpoint of a controller. Use with RolesGuard. */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES, roles);

/**
 * REST guard for role checks (spec 002/R6). It runs after the global
 * AuthGuard, so the request already has the logged-in user. A user
 * without one of the roles gets 403.
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const roles = this.reflector.getAllAndOverride<Role[] | undefined>(ROLES, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!roles || roles.length === 0) return true;
    const role = context.switchToHttp().getRequest<Partial<AuthenticatedRequest>>().auth?.user.role;
    if (role && roles.includes(role)) return true;
    throw new ForbiddenException(`Role ${roles.join(' or ')} required`);
  }
}
