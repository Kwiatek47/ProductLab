import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { HarnessModule } from '../harness/harness.module';
import { SessionsModule } from '../sessions/sessions.module';
import { UsersModule } from '../users/users.module';
import { AccountController } from './account.controller';
import { AccountService } from './account.service';

/**
 * Profile edit and account delete of the current user (spec 001/R8, R9).
 * Apart from UsersModule, because account delete needs auth, sessions and
 * the harness, and AuthModule itself imports UsersModule.
 */
@Module({
  imports: [UsersModule, AuthModule, SessionsModule, HarnessModule],
  controllers: [AccountController],
  providers: [AccountService],
})
export class AccountModule {}
