import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import { IncomingMessage } from 'node:http';
import { Authenticated } from './auth.service';

export const IS_PUBLIC = 'isPublic';

/** Marks an endpoint that works without a login session (spec 001/R7). */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** A request that passed the AuthGuard. */
export interface AuthenticatedRequest extends IncomingMessage {
  auth: Authenticated;
}

/** The logged-in user and login session of the current request. */
export const CurrentAuth = createParamDecorator(
  (_data: unknown, context: ExecutionContext): Authenticated =>
    context.switchToHttp().getRequest<AuthenticatedRequest>().auth,
);
