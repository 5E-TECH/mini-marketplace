import { Body, Controller, Get, HttpCode, HttpStatus, Post, Req, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ApiBadRequestResponse,
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { AuditService } from '../audit/audit.service.js';
import { ErrorCode } from '../common/errors.js';
import { errorExample } from '../common/swagger.js';
import type { Env } from '../config/env.js';
import { AdminRole } from '../generated/prisma/enums.js';
import { AuthErrorCode, SESSION_COOKIE, SESSION_TTL } from './auth.constants.js';
import {
  changePasswordSchema,
  loginSchema,
  resetConfirmSchema,
  resetRequestSchema,
  resetVerifySchema,
} from './auth.schemas.js';
import type { ChangePasswordBody, LoginBody, ResetConfirmBody, ResetRequestBody, ResetVerifyBody } from './auth.schemas.js';
import { ACCOUNT_BLOCKED, AuthService, lockedMessage } from './auth.service.js';
import { clientInfo } from './auth.types.js';
import type { AuthAdmin } from './auth.types.js';
import { clearSessionCookie, setSessionCookie } from './cookies.js';
import { CurrentAdmin, Public, Roles } from './decorators.js';
import { PasswordResetService, RESET_REQUEST_MESSAGE } from './password-reset.service.js';
import { SessionService } from './session.service.js';

const BOTH_ROLES = [AdminRole.ADMIN, AdminRole.MANAGER] as const;

const adminExample = { id: 1, login: 'admin', fullName: 'Administrator', role: 'ADMIN' };
const unauthorized = errorExample(HttpStatus.UNAUTHORIZED, '/admin/auth/me', undefined, AuthErrorCode.SessionExpired, 'Sessiya tugagan. Qaytadan kiring');
const csrf = errorExample(HttpStatus.FORBIDDEN, '/admin/auth/login', undefined, AuthErrorCode.CsrfOrigin, "So'rov ruxsat etilmagan manzildan keldi");

@ApiTags('Admin · Kirish')
@Controller('admin/auth')
export class AuthController {
  private readonly secureCookie: boolean;

  constructor(
    private readonly auth: AuthService,
    private readonly sessions: SessionService,
    private readonly reset: PasswordResetService,
    private readonly audit: AuditService,
    config: ConfigService<Env, true>,
  ) {
    this.secureCookie = config.get('NODE_ENV', { infer: true }) === 'production';
  }

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Kirish',
    description:
      `Muvaffaqiyatli bo'lsa \`${SESSION_COOKIE}\` cookie'si o'rnatiladi (HttpOnly, SameSite=Strict, Path=/admin). ` +
      "«Eslab qolish» (remember) bo'lmasa — brauzer yopilganda chiqadi. 5 ta noto'g'ri urinishdan keyin 15 daqiqa blok.",
  })
  @ApiOkResponse({
    example: { admin: adminExample, session: { remember: false, expiresAt: '2026-11-28T22:00:00.000Z' } },
  })
  @ApiUnauthorizedResponse({
    description: "Login yoki parol noto'g'ri (login borligi oshkor qilinmaydi)",
    example: errorExample(HttpStatus.UNAUTHORIZED, '/admin/auth/login', undefined, AuthErrorCode.InvalidCredentials, "Login yoki parol noto'g'ri", {
      remainingAttempts: 4,
    }),
  })
  @ApiTooManyRequestsResponse({
    description: 'Blok: `Retry-After` sarlavhasi va `details.retryAfterSeconds`',
    example: errorExample(HttpStatus.TOO_MANY_REQUESTS, '/admin/auth/login', undefined, AuthErrorCode.LoginLocked, lockedMessage(900), {
      retryAfterSeconds: 900,
    }),
  })
  @ApiBadRequestResponse({
    example: errorExample(HttpStatus.BAD_REQUEST, '/admin/auth/login', [{ field: 'password', message: 'Parolni kiriting' }], ErrorCode.Validation, "Ma'lumotlar noto'g'ri to'ldirilgan"),
  })
  @ApiForbiddenResponse({
    description: 'Bloklangan admin to‘g‘ri parol yozdi (urinish blokka sanalmaydi; parol xato bo‘lsa — 401) yoki begona saytdan kelgan so‘rov (CSRF)',
    examples: {
      ACCOUNT_BLOCKED: { summary: 'Hisob bloklangan', value: errorExample(HttpStatus.FORBIDDEN, '/admin/auth/login', undefined, AuthErrorCode.AccountBlocked, ACCOUNT_BLOCKED) },
      CSRF_ORIGIN: { summary: 'Begona sayt', value: csrf },
    },
  })
  async login(@Body({ schema: loginSchema }) body: LoginBody, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const { admin, session } = await this.auth.login(body, clientInfo(req));
    setSessionCookie(res, session.token, {
      secure: this.secureCookie,
      maxAgeMs: session.remember ? SESSION_TTL.remember.absoluteMs : undefined,
    });
    return { admin, session: { remember: session.remember, expiresAt: session.expiresAt } };
  }

  @Roles(...BOTH_ROLES)
  @Get('me')
  @ApiCookieAuth()
  @ApiOperation({ summary: 'Kirgan admin va sessiya (menyu rolga qarab quriladi)' })
  @ApiOkResponse({
    example: {
      admin: adminExample,
      session: {
        id: '6f1c1d1e-8a0b-4c4e-9a59-0d8f7a1e2b3c',
        remember: false,
        createdAt: '2026-11-28T10:00:00.000Z',
        expiresAt: '2026-11-28T22:00:00.000Z',
        absoluteExpiresAt: '2026-11-29T10:00:00.000Z',
      },
    },
  })
  @ApiUnauthorizedResponse({ example: unauthorized })
  me(@CurrentAdmin() admin: AuthAdmin) {
    return this.auth.me(admin);
  }

  @Roles(...BOTH_ROLES)
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiCookieAuth()
  @ApiOperation({ summary: 'Chiqish (shu qurilma)' })
  @ApiNoContentResponse()
  @ApiUnauthorizedResponse({ example: unauthorized })
  async logout(@CurrentAdmin() admin: AuthAdmin, @Res({ passthrough: true }) res: Response) {
    await this.sessions.revoke(admin.sessionId);
    await this.audit.record({ action: 'auth.logout', section: 'auth', entityId: admin.id, entityLabel: admin.login });
    clearSessionCookie(res, this.secureCookie);
  }

  @Roles(...BOTH_ROLES)
  @Post('logout-all')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiCookieAuth()
  @ApiOperation({ summary: 'Barcha qurilmalardan chiqish (shu qurilma ham)' })
  @ApiNoContentResponse()
  @ApiUnauthorizedResponse({ example: unauthorized })
  async logoutAll(@CurrentAdmin() admin: AuthAdmin, @Res({ passthrough: true }) res: Response) {
    const closedSessions = await this.sessions.revokeAll(admin.id);
    await this.audit.record({
      action: 'auth.logout_all',
      section: 'auth',
      entityId: admin.id,
      entityLabel: admin.login,
      changes: { closedSessions },
    });
    clearSessionCookie(res, this.secureCookie);
  }

  @Roles(...BOTH_ROLES)
  @Post('change-password')
  @HttpCode(HttpStatus.OK)
  @ApiCookieAuth()
  @ApiOperation({ summary: "O'z parolini almashtirish (boshqa qurilmalardagi sessiyalar yopiladi)" })
  @ApiOkResponse({ example: { closedSessions: 2 } })
  @ApiBadRequestResponse({
    example: errorExample(HttpStatus.BAD_REQUEST, '/admin/auth/change-password', [{ field: 'currentPassword', message: "Joriy parol noto'g'ri" }], AuthErrorCode.WrongPassword, "Joriy parol noto'g'ri"),
  })
  @ApiUnauthorizedResponse({ example: unauthorized })
  changePassword(@CurrentAdmin() admin: AuthAdmin, @Body({ schema: changePasswordSchema }) body: ChangePasswordBody) {
    return this.auth.changePassword(admin, body);
  }

  @Public()
  @Post('password-reset/request')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Parolni tiklash, 1-qadam: kod so‘rash',
    description: "Javob har doim bir xil — login bor-yo'qligi oshkor qilinmaydi. Qayta so'rash 45 soniyadan keyin.",
  })
  @ApiOkResponse({ example: { message: RESET_REQUEST_MESSAGE, codeTtlSeconds: 600, resendAfterSeconds: 45 } })
  @ApiTooManyRequestsResponse({
    example: errorExample(HttpStatus.TOO_MANY_REQUESTS, '/admin/auth/password-reset/request', undefined, AuthErrorCode.ResetCooldown, "Kodni qayta so'rash uchun 32 soniya kuting", {
      retryAfterSeconds: 32,
    }),
  })
  requestReset(@Body({ schema: resetRequestSchema }) body: ResetRequestBody, @Req() req: Request) {
    return this.reset.request(body.login, clientInfo(req));
  }

  @Public()
  @Post('password-reset/verify')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Parolni tiklash, 2-qadam: Telegram kodini tekshirish', description: '5 ta noto‘g‘ri urinishdan keyin yangi kod so‘raladi.' })
  @ApiOkResponse({ example: { resetToken: 'Vb2y4R8oQm1n7XkP0sLq9wE3tZ5cH6jA2dF8gK1mN0o', expiresInSeconds: 600 } })
  @ApiBadRequestResponse({
    example: errorExample(HttpStatus.BAD_REQUEST, '/admin/auth/password-reset/verify', undefined, AuthErrorCode.InvalidResetCode, "Kod noto'g'ri. Yana 4 ta urinish qoldi", {
      remainingAttempts: 4,
    }),
  })
  verifyReset(@Body({ schema: resetVerifySchema }) body: ResetVerifyBody) {
    return this.reset.verify(body);
  }

  @Public()
  @Post('password-reset/confirm')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Parolni tiklash, 3-qadam: yangi parol', description: 'Standart bo‘yicha hamma qurilmalardagi sessiyalar yopiladi.' })
  @ApiOkResponse({ example: { message: 'Parol yangilandi. Endi yangi parol bilan kiring', closedSessions: 1 } })
  @ApiBadRequestResponse({
    example: errorExample(HttpStatus.BAD_REQUEST, '/admin/auth/password-reset/confirm', [{ field: 'newPassword', message: "Kamida bitta raqam bo'lishi kerak" }], ErrorCode.Validation, "Ma'lumotlar noto'g'ri to'ldirilgan"),
  })
  confirmReset(@Body({ schema: resetConfirmSchema }) body: ResetConfirmBody) {
    return this.reset.confirm(body);
  }
}
