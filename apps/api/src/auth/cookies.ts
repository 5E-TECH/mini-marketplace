import type { Request, Response } from 'express';
import { SESSION_COOKIE, SESSION_COOKIE_PATH } from './auth.constants.js';

/** `Cookie` sarlavhasidan bitta qiymat (cookie-parser'siz). */
export function readCookie(req: Pick<Request, 'headers'>, name: string): string | undefined {
  const header = req.headers.cookie;
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index < 0) continue;
    if (part.slice(0, index).trim() !== name) continue;
    const value = part.slice(index + 1).trim();
    try {
      return decodeURIComponent(value);
    } catch {
      return value;
    }
  }
  return undefined;
}

interface SessionCookieOptions {
  secure: boolean;
  /** Bo'lsa — doimiy cookie (brauzer yopilsa ham saqlanadi), bo'lmasa — brauzer sessiyasi cookie'si */
  maxAgeMs?: number;
}

export function setSessionCookie(res: Response, token: string, options: SessionCookieOptions) {
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: options.secure,
    sameSite: 'strict',
    path: SESSION_COOKIE_PATH,
    ...(options.maxAgeMs ? { maxAge: options.maxAgeMs } : {}),
  });
}

export function clearSessionCookie(res: Response, secure: boolean) {
  res.clearCookie(SESSION_COOKIE, { httpOnly: true, secure, sameSite: 'strict', path: SESSION_COOKIE_PATH });
}
