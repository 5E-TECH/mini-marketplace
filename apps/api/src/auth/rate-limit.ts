import { CanActivate, ExecutionContext, HttpStatus, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { AppException, ErrorCode } from '../common/errors.js';
import { AuthThrottleService } from './auth-throttle.service.js';

export const RATE_LIMIT = 'rate-limit';

export interface RateLimitOptions {
  /** Hisoblagich nomi (endpointlar alohida sanaladi) */
  scope: string;
  limit: number;
  windowSeconds: number;
}

/**
 * Bitta IP'dan so'rovlar chegarasi (botlarga qarshi). Oshsa — 429 va `Retry-After`.
 * Diqqat: sayt serverda tayyorlanganda (SSR) so'rov Next.js serveridan keladi — u mijoz IP'sini
 * `X-Forwarded-For` da uzatishi va API `trust proxy` sozlamasi shunga mos bo'lishi kerak (OPS-01).
 */
export const RateLimit = (options: RateLimitOptions) => SetMetadata(RATE_LIMIT, options);

@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly throttle: AuthThrottleService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') return true;
    const options = this.reflector.getAllAndOverride<RateLimitOptions | undefined>(RATE_LIMIT, [context.getHandler(), context.getClass()]);
    if (!options) return true;
    const req = context.switchToHttp().getRequest<Request>();
    const wait = await this.throttle.hit(options.scope, req.ip ?? 'unknown', options.limit, options.windowSeconds);
    if (wait) {
      throw new AppException(HttpStatus.TOO_MANY_REQUESTS, ErrorCode.TooManyRequests, "So'rovlar juda ko'p, birozdan keyin urinib ko'ring", undefined, {
        retryAfterSeconds: wait,
      });
    }
    return true;
  }
}
