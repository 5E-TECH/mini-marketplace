import { CanActivate, ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PATH_METADATA } from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';
import type { Response } from 'express';
import { AppException, ErrorCode } from '../common/errors.js';
import type { Env } from '../config/env.js';
import { AdminRole } from '../generated/prisma/enums.js';
import { AuthErrorCode, SESSION_COOKIE } from './auth.constants.js';
import type { AdminRequest } from './auth.types.js';
import { clearSessionCookie, readCookie } from './cookies.js';
import { isTrustedRequestOrigin, resolveAdminOrigins } from './csrf.js';
import { IS_PUBLIC, ROLES } from './decorators.js';
import { SessionService } from './session.service.js';

const isAdminPath = (path: unknown): boolean =>
  (Array.isArray(path) ? path : [path]).some((value) => typeof value === 'string' && /^\/?admin(\/|$)/.test(value));

/**
 * Global guard: `admin/...` controllerlarining hammasi sukut bo'yicha yopiq.
 * 1. O'zgartiruvchi so'rov begona saytdan kelsa — 403 (CSRF).
 * 2. `@Public()` bo'lmasa — yaroqli sessiya kerak, aks holda 401.
 * 3. `@Roles(...)` bo'lmasa — faqat Administrator; ruxsat yo'q bo'lsa 403.
 * Sayt (ochiq) yo'llariga tegmaydi.
 */
@Injectable()
export class AdminAuthGuard implements CanActivate {
  private readonly adminOrigins: string[];
  private readonly secureCookie: boolean;

  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionService,
    config: ConfigService<Env, true>,
  ) {
    const env = { NODE_ENV: config.get('NODE_ENV', { infer: true }), ADMIN_ORIGINS: config.get('ADMIN_ORIGINS', { infer: true }) };
    this.adminOrigins = resolveAdminOrigins(env);
    this.secureCookie = env.NODE_ENV === 'production';
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') return true;
    if (!isAdminPath(Reflect.getMetadata(PATH_METADATA, context.getClass()))) return true;

    const http = context.switchToHttp();
    const req = http.getRequest<AdminRequest>();

    if (!isTrustedRequestOrigin(req, this.adminOrigins)) {
      throw new AppException(HttpStatus.FORBIDDEN, AuthErrorCode.CsrfOrigin, "So'rov ruxsat etilmagan manzildan keldi");
    }

    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;

    const token = readCookie(req, SESSION_COOKIE);
    if (!token) {
      throw new AppException(HttpStatus.UNAUTHORIZED, ErrorCode.Unauthorized, 'Avval tizimga kiring');
    }
    const admin = await this.sessions.validate(token);
    if (!admin) {
      clearSessionCookie(http.getResponse<Response>(), this.secureCookie);
      throw new AppException(HttpStatus.UNAUTHORIZED, AuthErrorCode.SessionExpired, 'Sessiya tugagan. Qaytadan kiring');
    }
    req.admin = admin;

    const roles = this.reflector.getAllAndOverride<AdminRole[] | undefined>(ROLES, targets) ?? [AdminRole.ADMIN];
    if (!roles.includes(admin.role)) {
      throw new AppException(HttpStatus.FORBIDDEN, ErrorCode.Forbidden, "Bu bo'lim uchun ruxsat yo'q");
    }
    return true;
  }
}
