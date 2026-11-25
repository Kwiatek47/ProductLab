import { Body, Controller, Get, HttpCode, Post, Req, Res, UseGuards } from '@nestjs/common';
import { IncomingMessage, ServerResponse } from 'node:http';
import { NoInput } from '../common/validation';
import type { PublicUser } from '../users/users.service';
import { LoginDto, RegisterDto } from './auth.dto';
import type { Authenticated } from './auth.service';
import { AuthService } from './auth.service';
import { CurrentAuth, Public } from './auth.decorators';
import { clearedLoginCookie, loginCookie, readLoginSessionId } from './login-cookie';
import { LoginRateLimitGuard } from './login-rate-limit.guard';

/** Contract: docs/api.md, "Account". Spec 001. */
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Post('register')
  async register(
    @Body() dto: RegisterDto,
    @Req() request: IncomingMessage,
    @Res({ passthrough: true }) response: ServerResponse,
  ): Promise<PublicUser> {
    const result = await this.auth.register(dto, readLoginSessionId(request.headers.cookie));
    return withCookie(response, result);
  }

  @Public()
  @Post('login')
  @HttpCode(200)
  @UseGuards(LoginRateLimitGuard)
  async login(
    @Body() dto: LoginDto,
    @Req() request: IncomingMessage,
    @Res({ passthrough: true }) response: ServerResponse,
  ): Promise<PublicUser> {
    const result = await this.auth.login(dto, readLoginSessionId(request.headers.cookie));
    return withCookie(response, result);
  }

  @Public()
  @Post('logout')
  @HttpCode(204)
  @NoInput('body', 'query')
  async logout(
    @Req() request: IncomingMessage,
    @Res({ passthrough: true }) response: ServerResponse,
  ): Promise<void> {
    await this.auth.logout(readLoginSessionId(request.headers.cookie));
    response.setHeader('Set-Cookie', clearedLoginCookie());
  }

  @Get('me')
  @NoInput('query')
  me(@CurrentAuth() auth: Authenticated): PublicUser {
    return auth.user;
  }
}

function withCookie(response: ServerResponse, result: Authenticated): PublicUser {
  response.setHeader('Set-Cookie', loginCookie(result.loginSessionId));
  return result.user;
}
