/** API bilan umumiy tiplar (apps/api dagi javoblar bilan bir xil). */

export type AdminRole = 'ADMIN' | 'MANAGER';

export interface Admin {
  id: number;
  login: string;
  fullName: string;
  role: AdminRole;
}

export interface AdminSession {
  id?: string;
  remember: boolean;
  createdAt?: string;
  expiresAt: string;
  absoluteExpiresAt?: string;
}

export interface FieldError {
  field: string;
  message: string;
}

/** API xato javobi (apps/api/src/common/errors.ts → ErrorBody) */
export interface ErrorBody {
  statusCode: number;
  code: string;
  message: string;
  fields?: FieldError[];
  details?: Record<string, unknown>;
  path?: string;
  requestId?: string;
  timestamp?: string;
}

/** API xato kodlari — frontend shu kod bo'yicha qaror qiladi, xabar matni API'dan keladi. */
export const ErrorCode = {
  Validation: 'VALIDATION_ERROR',
  Unauthorized: 'UNAUTHORIZED',
  Forbidden: 'FORBIDDEN',
  NotFound: 'NOT_FOUND',
  Conflict: 'CONFLICT',
  TooManyRequests: 'TOO_MANY_REQUESTS',
  ServiceUnavailable: 'SERVICE_UNAVAILABLE',
  // Kirish (apps/api/src/auth/auth.constants.ts)
  InvalidCredentials: 'INVALID_CREDENTIALS',
  LoginLocked: 'LOGIN_LOCKED',
  /** Bloklangan admin to'g'ri parol yozdi (403) */
  AccountBlocked: 'ACCOUNT_BLOCKED',
  SessionExpired: 'SESSION_EXPIRED',
  CsrfOrigin: 'CSRF_ORIGIN',
} as const;
