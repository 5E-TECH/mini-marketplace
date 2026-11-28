import { createHash } from 'node:crypto';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { Redis } from 'ioredis';
import { AppException, ErrorCode } from '../common/errors.js';
import { REDIS } from '../redis/redis.module.js';
import { LOGIN_LOCK_SECONDS, LOGIN_MAX_FAILURES } from './auth.constants.js';

/** Kalitda login ochiq yozilmaydi va uzunligi cheklangan bo'ladi */
const keyPart = (value: string) => createHash('sha256').update(value).digest('hex').slice(0, 32);

export const loginFailuresKey = (login: string) => `auth:login:failures:${keyPart(login)}`;
export const loginLockKey = (login: string) => `auth:login:lock:${keyPart(login)}`;

export interface FailureResult {
  /** 0 — blok yo'q; aks holda blok tugashigacha soniyalar */
  lockedForSeconds: number;
  remainingAttempts: number;
}

/**
 * Parol tanlashdan himoya (Redis'da):
 * - login bo'yicha: 5 ta noto'g'ri urinish → 15 daqiqa blok. Mavjud bo'lmagan login ham xuddi shunday
 *   bloklanadi — javobdan login bor-yo'qligini bilib bo'lmaydi;
 * - IP bo'yicha: oyna ichida so'rovlar soni cheklangan.
 * Redis ishlamasa kirish rad etiladi (503) — himoyasiz ochib qo'yilmaydi.
 */
@Injectable()
export class AuthThrottleService {
  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  async lockedFor(login: string): Promise<number> {
    const ttl = await this.guard(() => this.redis.ttl(loginLockKey(login)));
    return ttl > 0 ? ttl : 0;
  }

  async registerFailure(login: string): Promise<FailureResult> {
    const key = loginFailuresKey(login);
    const result = await this.guard(() => this.redis.multi().incr(key).expire(key, LOGIN_LOCK_SECONDS, 'NX').exec());
    const failures = Number(result?.[0]?.[1] ?? 0);
    if (failures >= LOGIN_MAX_FAILURES) {
      await this.guard(() => this.redis.multi().set(loginLockKey(login), '1', 'EX', LOGIN_LOCK_SECONDS).del(key).exec());
      return { lockedForSeconds: LOGIN_LOCK_SECONDS, remainingAttempts: 0 };
    }
    return { lockedForSeconds: 0, remainingAttempts: LOGIN_MAX_FAILURES - failures };
  }

  /** Muvaffaqiyatli kirish yoki parol tiklangach hisob noldan boshlanadi. */
  async reset(login: string): Promise<void> {
    await this.guard(() => this.redis.del(loginFailuresKey(login), loginLockKey(login)));
  }

  /**
   * Oddiy oyna bo'yicha cheklov. Chegaradan oshsa — oyna tugashigacha soniyalar, aks holda 0.
   */
  async hit(scope: string, subject: string, limit: number, windowSeconds: number): Promise<number> {
    const key = `ratelimit:${scope}:${keyPart(subject)}`;
    const result = await this.guard(() => this.redis.multi().incr(key).expire(key, windowSeconds, 'NX').ttl(key).exec());
    const count = Number(result?.[0]?.[1] ?? 0);
    const ttl = Number(result?.[2]?.[1] ?? windowSeconds);
    return count > limit ? Math.max(ttl, 1) : 0;
  }

  async guard<T>(run: () => Promise<T>): Promise<T> {
    try {
      return await run();
    } catch {
      throw new AppException(
        HttpStatus.SERVICE_UNAVAILABLE,
        ErrorCode.ServiceUnavailable,
        "Kirish vaqtincha ishlamayapti. Birozdan keyin qayta urinib ko'ring",
      );
    }
  }
}
