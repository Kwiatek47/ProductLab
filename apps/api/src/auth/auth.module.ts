import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { UsersModule } from '../users/users.module';
import { AuthController } from './auth.controller';
import { AuthGuard } from './auth.guard';
import { AuthService } from './auth.service';
import { LoginSessionEvents } from './login-session-events';
import { LoginRateLimitStore } from './login-rate-limit.store';
import { LoginSessionStore } from './login-session.store';

@Module({
  imports: [UsersModule],
  controllers: [AuthController],
  providers: [
    AuthService,
    LoginSessionStore,
    LoginRateLimitStore,
    LoginSessionEvents,
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
  exports: [AuthService, LoginSessionEvents],
})
export class AuthModule {}
