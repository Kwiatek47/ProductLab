import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { IncomingMessage, ServerResponse } from 'node:http';
import { AuthenticatedRequest, IS_PUBLIC } from './auth.decorators';
import { AuthService } from './auth.service';
import { loginCookie } from './login-cookie';

/**
 * Global REST guard. Every endpoint needs a valid login session unless it
 * is marked with @Public(). Each authenticated request extends the login
 * session and the cookie to 7 days again (spec 001/R4, R7).
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly auth: AuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean | undefined>(IS_PUBLIC, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic || context.getType() !== 'http') return true;

    const http = context.switchToHttp();
    const request = http.getRequest<IncomingMessage>();
    const auth = await this.auth.authenticate(request.headers.cookie);
    if (!auth) throw new UnauthorizedException('Login required');

    (request as AuthenticatedRequest).auth = auth;
    http.getResponse<ServerResponse>().setHeader('Set-Cookie', loginCookie(auth.loginSessionId));
    return true;
  }
}
