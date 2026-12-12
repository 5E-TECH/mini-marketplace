import { HttpStatus, Injectable } from '@nestjs/common';
import { AuditService, GUEST_ACTOR_NAME } from '../audit/audit.service.js';
import { AppException, ErrorCode } from '../common/errors.js';
import { hashPassword, verifyPassword } from '../common/password.js';
import { AuditActorType } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuthErrorCode, LOGIN_IP_LIMIT, LOGIN_MAX_FAILURES } from './auth.constants.js';
import type { ChangePasswordBody, LoginBody } from './auth.schemas.js';
import type { AuthAdmin, ClientInfo } from './auth.types.js';
import { AuthThrottleService } from './auth-throttle.service.js';
import { SessionService } from './session.service.js';

const INVALID_CREDENTIALS = "Login yoki parol noto'g'ri";
export const ACCOUNT_BLOCKED = 'Hisobingiz bloklangan — Administratorga murojaat qiling';

export const lockedMessage = (seconds: number) =>
  `${LOGIN_MAX_FAILURES} marta noto'g'ri urinish. Kirish ${Math.ceil(seconds / 60)} daqiqaga bloklandi`;

export const adminView = (admin: { id: number; login: string; fullName: string; role: string }) => ({
  id: admin.id,
  login: admin.login,
  fullName: admin.fullName,
  role: admin.role,
});

@Injectable()
export class AuthService {
  /** Mavjud bo'lmagan login uchun ham parol tekshiriladi — javob vaqtidan login borligini bilib bo'lmaydi */
  private dummyHash?: Promise<string>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly sessions: SessionService,
    private readonly throttle: AuthThrottleService,
    private readonly audit: AuditService,
  ) {}

  async login(body: LoginBody, client: ClientInfo) {
    const ipWait = await this.throttle.hit('login-ip', client.ip ?? 'unknown', LOGIN_IP_LIMIT.limit, LOGIN_IP_LIMIT.windowSeconds);
    if (ipWait) {
      throw new AppException(HttpStatus.TOO_MANY_REQUESTS, ErrorCode.TooManyRequests, "So'rovlar juda ko'p, birozdan keyin urinib ko'ring", undefined, {
        retryAfterSeconds: ipWait,
      });
    }

    const admin = await this.prisma.adminUser.findUnique({ where: { login: body.login } });

    const lockedFor = await this.throttle.lockedFor(body.login);
    if (lockedFor) {
      await this.recordFailure(body.login, admin?.id, 'Blok vaqtida urinish');
      throw this.locked(lockedFor);
    }

    // O'chirilgan admin — mavjud bo'lmagan login kabi. Bloklanganning paroli ham tekshiriladi (javob vaqti bir xil)
    const found = admin !== null && admin.deletedAt === null ? admin : null;
    const valid = found
      ? await verifyPassword(body.password, found.passwordHash)
      : (await verifyPassword(body.password, await this.dummy()), false);

    if (!valid || !found) {
      const failure = await this.throttle.registerFailure(body.login);
      const reason = !admin ? "Bunday login yo'q" : !found || !found.isActive ? "Admin bloklangan yoki o'chirilgan" : "Noto'g'ri parol";
      await this.recordFailure(body.login, admin?.id, reason, failure.lockedForSeconds || undefined);
      if (failure.lockedForSeconds) throw this.locked(failure.lockedForSeconds);
      throw new AppException(HttpStatus.UNAUTHORIZED, AuthErrorCode.InvalidCredentials, INVALID_CREDENTIALS, undefined, {
        remainingAttempts: failure.remainingAttempts,
      });
    }

    // Bloklangan admin to'g'ri parol yozdi: aniq xabar (faqat paroldan keyin — login borligi parolsiz oshkor bo'lmaydi),
    // urinish blokka sanalmaydi
    if (!found.isActive) {
      await this.recordFailure(body.login, found.id, "Bloklangan admin: parol to'g'ri");
      throw new AppException(HttpStatus.FORBIDDEN, AuthErrorCode.AccountBlocked, ACCOUNT_BLOCKED);
    }

    await this.throttle.reset(body.login);
    const session = await this.sessions.create(found.id, body.remember, client);
    await this.prisma.adminUser.update({ where: { id: found.id }, data: { lastLoginAt: new Date() } });
    await this.audit.record({
      action: 'auth.login',
      section: 'auth',
      entityId: found.id,
      entityLabel: found.login,
      changes: { remember: body.remember },
      actor: { type: AuditActorType.ADMIN, id: found.id, name: found.fullName },
    });
    return { admin: adminView(found), session };
  }

  async me(current: AuthAdmin) {
    const session = await this.sessions.find(current.sessionId);
    return {
      admin: adminView(current),
      session: session && {
        id: session.id,
        remember: session.remember,
        createdAt: session.createdAt,
        expiresAt: session.expiresAt,
        absoluteExpiresAt: session.absoluteExpiresAt,
      },
    };
  }

  /** O'z parolini almashtirish: joriy qurilma qoladi, boshqa sessiyalar yopiladi. */
  async changePassword(current: AuthAdmin, body: ChangePasswordBody) {
    const admin = await this.prisma.adminUser.findUniqueOrThrow({ where: { id: current.id } });
    if (!(await verifyPassword(body.currentPassword, admin.passwordHash))) {
      throw new AppException(HttpStatus.BAD_REQUEST, AuthErrorCode.WrongPassword, "Joriy parol noto'g'ri", [
        { field: 'currentPassword', message: "Joriy parol noto'g'ri" },
      ]);
    }
    if (await verifyPassword(body.newPassword, admin.passwordHash)) {
      throw new AppException(HttpStatus.BAD_REQUEST, ErrorCode.Validation, "Ma'lumotlar noto'g'ri to'ldirilgan", [
        { field: 'newPassword', message: 'Yangi parol eskisidan farq qilishi kerak' },
      ]);
    }
    await this.prisma.adminUser.update({
      where: { id: admin.id },
      data: { passwordHash: await hashPassword(body.newPassword), passwordChangedAt: new Date() },
    });
    const closedSessions = await this.sessions.revokeAll(admin.id, current.sessionId);
    await this.audit.record({
      action: 'auth.password_changed',
      section: 'auth',
      entityId: admin.id,
      entityLabel: admin.login,
      changes: { closedSessions },
    });
    return { closedSessions };
  }

  /** Muvaffaqiyatsiz kirish jurnalga: kim urindi (login), IP, sabab. Parol yozilmaydi. */
  private recordFailure(login: string, adminId: number | undefined, reason: string, lockedForSeconds?: number) {
    return this.audit.record({
      action: 'auth.login_failed',
      section: 'auth',
      entityId: adminId,
      entityLabel: login,
      changes: { reason, ...(lockedForSeconds ? { lockedForSeconds } : {}) },
      actor: { type: AuditActorType.GUEST, name: GUEST_ACTOR_NAME },
    });
  }

  private locked(seconds: number) {
    return new AppException(HttpStatus.TOO_MANY_REQUESTS, AuthErrorCode.LoginLocked, lockedMessage(seconds), undefined, {
      retryAfterSeconds: seconds,
    });
  }

  private dummy(): Promise<string> {
    this.dummyHash ??= hashPassword('nafis-dummy-password-1');
    return this.dummyHash;
  }
}
