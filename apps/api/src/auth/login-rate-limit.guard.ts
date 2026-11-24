import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { IncomingMessage } from 'node:http';
import { LoginRateLimitStore } from './login-rate-limit.store';

/** Express sets `ip` on every request. */
type RequestWithIp = IncomingMessage & { ip?: string };

/**
 * Guard of `POST /api/auth/login` (spec 001/R10). Guards run before the
 * validation pipe, so every attempt counts, even one with a bad body.
 */
@Injectable()
export class LoginRateLimitGuard implements CanActivate {
  constructor(private readonly attempts: LoginRateLimitStore) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<RequestWithIp>();
    const ip = request.ip ?? request.socket.remoteAddress ?? 'unknown';
    if (!(await this.attempts.tryAttempt(ip))) {
      throw new HttpException('Too many login attempts', HttpStatus.TOO_MANY_REQUESTS);
    }
    return true;
  }
}
