import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Redis } from 'ioredis';
import { AuditService, GUEST_ACTOR_NAME } from '../audit/audit.service.js';
import { AppException, ErrorCode } from '../common/errors.js';
import { hashPassword, verifyPassword } from '../common/password.js';
import type { Env } from '../config/env.js';
import { AuditActorType } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { REDIS } from '../redis/redis.module.js';
import { TelegramNotifier } from '../telegram/telegram.queue.js';
import {
  AuthErrorCode,
  RESET_CODE_MAX_ATTEMPTS,
  RESET_CODE_TTL_SECONDS,
  RESET_IP_LIMIT,
  RESET_RESEND_SECONDS,
  RESET_TOKEN_TTL_SECONDS,
} from './auth.constants.js';
import type { ResetConfirmBody, ResetVerifyBody } from './auth.schemas.js';
import type { ClientInfo } from './auth.types.js';
import { AuthThrottleService } from './auth-throttle.service.js';
import { SessionService } from './session.service.js';

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');
const keyPart = (login: string) => sha256(login).slice(0, 32);

export const resetCooldownKey = (login: string) => `auth:reset:cooldown:${keyPart(login)}`;
export const resetCodeKey = (login: string) => `auth:reset:code:${keyPart(login)}`;
const resetTokenKey = (token: string) => `auth:reset:token:${sha256(token)}`;

export const RESET_REQUEST_MESSAGE =
  "Agar bu login mavjud va Telegram ulangan bo'lsa, «Tarvuz market admin» botidan 6 xonali kod keladi. Kod 10 daqiqa amal qiladi. " +
  "Telegram bog'lanmagan bo'lsa, Administratorga murojaat qiling — u parolni Sozlamalar › Adminlar bo'limidan yangilaydi.";

/** Urinishni atomar sanaydi: kod yo'q bo'lsa nil, bor bo'lsa [urinishlar, adminId, hash] */
const COUNT_ATTEMPT = `
if redis.call('EXISTS', KEYS[1]) == 0 then return nil end
local attempts = redis.call('HINCRBY', KEYS[1], 'attempts', 1)
return { attempts, redis.call('HGET', KEYS[1], 'adminId'), redis.call('HGET', KEYS[1], 'hash') }`;

/**
 * Parolni tiklash (3 qadam): login → Telegram'dagi 6 xonali kod → yangi parol.
 * Hamma holatda javob bir xil — login bor-yo'qligi, Telegram ulangan-ulanmaganligi oshkor bo'lmaydi.
 * Mavjud bo'lmagan login uchun ham «soxta» kod yozuvi yaratiladi, shuning uchun urinishlar soni
 * va qayta yuborish vaqti ham bir xil ishlaydi.
 */
@Injectable()
export class PasswordResetService {
  private readonly logger = new Logger('PasswordReset');
  private readonly secret: string;

  constructor(
    @Inject(REDIS) private readonly redis: Redis,
    private readonly prisma: PrismaService,
    private readonly sessions: SessionService,
    private readonly throttle: AuthThrottleService,
    private readonly telegram: TelegramNotifier,
    private readonly audit: AuditService,
    config: ConfigService<Env, true>,
  ) {
    this.secret = config.get('AUTH_SECRET', { infer: true });
  }

  async request(login: string, client: ClientInfo) {
    const ipWait = await this.throttle.hit('reset-ip', client.ip ?? 'unknown', RESET_IP_LIMIT.limit, RESET_IP_LIMIT.windowSeconds);
    if (ipWait) throw this.cooldown(ipWait);

    const started = await this.throttle.guard(() => this.redis.set(resetCooldownKey(login), '1', 'EX', RESET_RESEND_SECONDS, 'NX'));
    if (started !== 'OK') {
      const ttl = await this.throttle.guard(() => this.redis.ttl(resetCooldownKey(login)));
      throw this.cooldown(ttl > 0 ? ttl : RESET_RESEND_SECONDS);
    }

    const admin = await this.prisma.adminUser.findFirst({
      where: { login, isActive: true, deletedAt: null },
      select: { id: true, telegramChatId: true },
    });
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    const key = resetCodeKey(login);
    await this.throttle.guard(() =>
      this.redis
        .multi()
        .del(key)
        .hset(key, { adminId: admin?.id ?? '', hash: this.sign(login, code), attempts: 0 })
        .expire(key, RESET_CODE_TTL_SECONDS)
        .exec(),
    );

    if (admin?.telegramChatId) {
      await this.telegram.send(
        {
          chatId: admin.telegramChatId,
          purpose: 'parol tiklash kodi',
          text:
            `Tarvuz market admin: parolni tiklash kodi — ${code}\n` +
            `Kod 10 daqiqa amal qiladi. Agar siz so'ramagan bo'lsangiz, bu xabarni e'tiborsiz qoldiring.`,
        },
        // Kod navbat yozuvida saqlanib qolmasin
        { attempts: 3, removeOnComplete: true },
      );
    } else if (admin) {
      this.logger.warn(`Admin #${admin.id} parol tiklashni so'radi, lekin Telegram ulanmagan`);
    }
    // Javob hamma uchun bir xil, jurnalda esa Administrator haqiqiy holatni ko'radi
    await this.audit.record({
      action: 'auth.password_reset_requested',
      section: 'auth',
      entityId: admin?.id,
      entityLabel: login,
      changes: { telegram: !admin ? "login topilmadi" : admin.telegramChatId ? 'kod yuborildi' : 'Telegram ulanmagan' },
      actor: { type: AuditActorType.GUEST, name: GUEST_ACTOR_NAME },
    });

    return { message: RESET_REQUEST_MESSAGE, codeTtlSeconds: RESET_CODE_TTL_SECONDS, resendAfterSeconds: RESET_RESEND_SECONDS };
  }

  /** 2-qadam: kod to'g'ri bo'lsa — yangi parolni saqlash uchun bir martalik token. */
  async verify({ login, code }: ResetVerifyBody) {
    const key = resetCodeKey(login);
    const result = (await this.throttle.guard(() => this.redis.eval(COUNT_ATTEMPT, 1, key))) as [number, string, string] | null;
    if (!result) {
      throw this.invalidCode("Kod muddati o'tgan yoki so'ralmagan. Yangi kod so'rang", 0);
    }

    const [attempts, adminId, storedHash] = result;
    const expected = Buffer.from(storedHash, 'hex');
    const actual = Buffer.from(this.sign(login, code), 'hex');
    const matches = adminId !== '' && expected.length === actual.length && timingSafeEqual(expected, actual);

    if (matches) {
      await this.throttle.guard(() => this.redis.del(key));
      const resetToken = randomBytes(32).toString('base64url');
      await this.throttle.guard(() => this.redis.set(resetTokenKey(resetToken), adminId, 'EX', RESET_TOKEN_TTL_SECONDS));
      return { resetToken, expiresInSeconds: RESET_TOKEN_TTL_SECONDS };
    }

    const remaining = Math.max(RESET_CODE_MAX_ATTEMPTS - Number(attempts), 0);
    if (remaining === 0) {
      await this.throttle.guard(() => this.redis.del(key));
      throw this.invalidCode("Kod noto'g'ri. Urinishlar tugadi — yangi kod so'rang", 0);
    }
    throw this.invalidCode(`Kod noto'g'ri. Yana ${remaining} ta urinish qoldi`, remaining);
  }

  /** 3-qadam: yangi parol. Token bir martalik; standart bo'yicha hamma sessiyalar yopiladi. */
  async confirm({ resetToken, newPassword, logoutOtherDevices }: ResetConfirmBody) {
    const tokenKey = resetTokenKey(resetToken);
    const adminId = Number(await this.throttle.guard(() => this.redis.get(tokenKey)));
    const admin = adminId
      ? await this.prisma.adminUser.findFirst({ where: { id: adminId, isActive: true, deletedAt: null } })
      : null;
    if (!admin) throw this.invalidToken();

    if (await verifyPassword(newPassword, admin.passwordHash)) {
      throw new AppException(HttpStatus.BAD_REQUEST, ErrorCode.Validation, "Ma'lumotlar noto'g'ri to'ldirilgan", [
        { field: 'newPassword', message: 'Yangi parol eskisidan farq qilishi kerak' },
      ]);
    }

    // Token faqat bir marta: ikkinchi parallel so'rov shu yerda to'xtaydi
    const consumed = await this.throttle.guard(() => this.redis.del(tokenKey));
    if (consumed !== 1) throw this.invalidToken();

    await this.prisma.adminUser.update({
      where: { id: admin.id },
      data: { passwordHash: await hashPassword(newPassword), passwordChangedAt: new Date() },
    });
    const closedSessions = logoutOtherDevices ? await this.sessions.revokeAll(admin.id) : 0;
    await this.throttle.reset(admin.login);
    await this.audit.record({
      action: 'auth.password_reset',
      section: 'auth',
      entityId: admin.id,
      entityLabel: admin.login,
      changes: { closedSessions },
      actor: { type: AuditActorType.ADMIN, id: admin.id, name: admin.fullName },
    });
    return { message: 'Parol yangilandi. Endi yangi parol bilan kiring', closedSessions };
  }

  private sign(login: string, code: string): string {
    return createHmac('sha256', this.secret).update(`${login}:${code}`).digest('hex');
  }

  private cooldown(seconds: number) {
    return new AppException(
      HttpStatus.TOO_MANY_REQUESTS,
      AuthErrorCode.ResetCooldown,
      `Kodni qayta so'rash uchun ${seconds} soniya kuting`,
      undefined,
      { retryAfterSeconds: seconds },
    );
  }

  private invalidCode(message: string, remainingAttempts: number) {
    return new AppException(HttpStatus.BAD_REQUEST, AuthErrorCode.InvalidResetCode, message, undefined, { remainingAttempts });
  }

  private invalidToken() {
    return new AppException(
      HttpStatus.BAD_REQUEST,
      AuthErrorCode.InvalidResetToken,
      "Tiklash muddati tugagan yoki havola ishlatilgan. Qaytadan boshlang",
    );
  }
}
