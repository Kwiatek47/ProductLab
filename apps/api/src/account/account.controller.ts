import { Body, Controller, Delete, HttpCode, Put, Res } from '@nestjs/common';
import { ServerResponse } from 'node:http';
import { CurrentAuth } from '../auth/auth.decorators';
import { NoInput } from '../common/validation';
import type { Authenticated } from '../auth/auth.service';
import { clearedLoginCookie } from '../auth/login-cookie';
import { type PublicUser, toPublicUser, UsersService } from '../users/users.service';
import { UpdateProfileDto } from './account.dto';
import { AccountService } from './account.service';

/** `/api/users/me`. Contract: docs/api.md, "Account". Spec 001/R8, R9, R12. */
@Controller('users')
export class AccountController {
  constructor(
    private readonly users: UsersService,
    private readonly account: AccountService,
  ) {}

  @Put('me')
  async updateProfile(@CurrentAuth() auth: Authenticated, @Body() dto: UpdateProfileDto): Promise<PublicUser> {
    return toPublicUser(await this.users.updateProfile(auth.user.id, dto));
  }

  @Delete('me')
  @NoInput('body', 'query')
  @HttpCode(204)
  async deleteAccount(
    @CurrentAuth() auth: Authenticated,
    @Res({ passthrough: true }) response: ServerResponse,
  ): Promise<void> {
    await this.account.delete(auth.user.id);
    response.setHeader('Set-Cookie', clearedLoginCookie());
  }
}
