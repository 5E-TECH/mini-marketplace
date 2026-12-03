import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { TelegramModule } from '../telegram/telegram.module.js';
import { AdminAuthGuard } from './admin-auth.guard.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { AuthThrottleService } from './auth-throttle.service.js';
import { PasswordResetService } from './password-reset.service.js';
import { RateLimitGuard } from './rate-limit.js';
import { SessionService } from './session.service.js';

@Module({
  imports: [TelegramModule],
  controllers: [AuthController],
  providers: [
    SessionService,
    AuthThrottleService,
    AuthService,
    PasswordResetService,
    // Hamma `admin/...` yo'llari sukut bo'yicha yopiq (sessiya + rol + CSRF)
    { provide: APP_GUARD, useClass: AdminAuthGuard },
    // `@RateLimit(...)` belgilangan ochiq yo'llarda IP bo'yicha cheklov
    { provide: APP_GUARD, useClass: RateLimitGuard },
  ],
  exports: [SessionService, AuthThrottleService],
})
export class AuthModule {}
