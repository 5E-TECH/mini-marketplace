import { HttpStatus, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { vi } from 'vitest';
import { AppException, ErrorCode } from '../common/errors.js';
import type { AuthThrottleService } from './auth-throttle.service.js';
import { RATE_LIMIT, RateLimit, RateLimitGuard, type RateLimitOptions } from './rate-limit.js';

class Controller {
  @RateLimit({ scope: 'order-page', limit: 120, windowSeconds: 60 })
  limited(this: void) {}

  open(this: void) {}
}

function context(handler: () => void, ip: string | undefined, type = 'http') {
  return {
    getType: () => type,
    getHandler: () => handler,
    getClass: () => Controller,
    switchToHttp: () => ({ getRequest: () => ({ ip }) }),
  } as unknown as ExecutionContext;
}

function setup(wait: number) {
  const hit = vi.fn((_scope: string, _subject: string, _limit: number, _window: number) => Promise.resolve(wait));
  const guard = new RateLimitGuard(new Reflector(), { hit } as unknown as AuthThrottleService);
  return { guard, hit };
}

describe('@RateLimit', () => {
  it('sozlama metadata sifatida yoziladi', () => {
    expect(Reflect.getMetadata(RATE_LIMIT, Controller.prototype.limited)).toEqual<RateLimitOptions>({ scope: 'order-page', limit: 120, windowSeconds: 60 });
  });

  it('chegara ichida — o‘tkazadi; hisob shu yo‘l nomi va IP bo‘yicha', async () => {
    const { guard, hit } = setup(0);
    await expect(guard.canActivate(context(Controller.prototype.limited, '203.0.113.7'))).resolves.toBe(true);
    expect(hit).toHaveBeenCalledWith('order-page', '203.0.113.7', 120, 60);
  });

  it('chegaradan oshsa — 429, qancha kutish kerakligi bilan', async () => {
    const { guard } = setup(42);
    const error = await guard.canActivate(context(Controller.prototype.limited, '203.0.113.7')).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AppException);
    const app = error as AppException;
    expect(app.getStatus()).toBe(HttpStatus.TOO_MANY_REQUESTS);
    expect(app.code).toBe(ErrorCode.TooManyRequests);
    expect(app.details).toEqual({ retryAfterSeconds: 42 });
  });

  it('dekoratorsiz yo‘l va HTTP bo‘lmagan kontekst — hisoblanmaydi', async () => {
    const { guard, hit } = setup(42);
    await expect(guard.canActivate(context(Controller.prototype.open, '203.0.113.7'))).resolves.toBe(true);
    await expect(guard.canActivate(context(Controller.prototype.limited, '203.0.113.7', 'rpc'))).resolves.toBe(true);
    expect(hit).not.toHaveBeenCalled();
  });

  it('IP noma’lum bo‘lsa ham ishlaydi (bitta umumiy hisob)', async () => {
    const { guard, hit } = setup(0);
    await guard.canActivate(context(Controller.prototype.limited, undefined));
    expect(hit).toHaveBeenCalledWith('order-page', 'unknown', 120, 60);
  });
});
