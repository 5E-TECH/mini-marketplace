import { ApiError, api } from './client';
import type { Admin, AdminSession } from './types';

export interface LoginInput {
  login: string;
  password: string;
  /** «Eslab qolish»: brauzer yopilib ochilsa ham kirgan holat */
  remember: boolean;
}

export interface AuthResponse {
  admin: Admin;
  session: AdminSession | null;
}

/** 1-qadam javobi: login bor-yo'qligidan qat'i nazar bir xil */
export interface ResetRequestResponse {
  message: string;
  /** Kod amal qilish muddati (600) */
  codeTtlSeconds: number;
  /** Qayta so'rash mumkin bo'lguncha (45) */
  resendAfterSeconds: number;
}

/** 2-qadam javobi: yangi parolni saqlash uchun bir martalik token */
export interface ResetVerifyResponse {
  resetToken: string;
  expiresInSeconds: number;
}

export interface ResetConfirmInput {
  resetToken: string;
  newPassword: string;
  /** Boshqa qurilmalardagi sessiyalarni yopish */
  logoutOtherDevices: boolean;
}

export interface ResetConfirmResponse {
  message: string;
  closedSessions: number;
}

/** Parolni tiklash xato kodlari (apps/api/src/auth/auth.constants.ts → AuthErrorCode) */
export const ResetErrorCode = {
  /** 429: kodni qayta so'rash uchun kutish kerak (`details.retryAfterSeconds`) */
  Cooldown: 'RESET_COOLDOWN',
  /** 400: kod noto'g'ri, muddati o'tgan yoki urinishlar tugagan (`details.remainingAttempts`) */
  InvalidCode: 'INVALID_RESET_CODE',
  /** 400: token muddati tugagan yoki ishlatilgan — qaytadan boshlash kerak */
  InvalidToken: 'INVALID_RESET_TOKEN',
} as const;

/** Xatodagi `details` dan son (`retryAfterSeconds`, `remainingAttempts`); yo'q bo'lsa `undefined` */
export function detailNumber(error: unknown, key: string): number | undefined {
  if (!(error instanceof ApiError)) return undefined;
  const value = error.details[key];
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined;
}

/** /admin/auth — kirish, joriy admin, chiqish, parolni tiklash (apps/api/src/auth/auth.controller.ts) */
export const authApi = {
  login: (input: LoginInput) => api.post<AuthResponse>('/admin/auth/login', input, { ignoreUnauthorized: true }),
  /** `ignoreUnauthorized` — 401 ni chaqiruvchi o'zi hal qiladi (ilova ochilganda «kirmagan» degani) */
  me: (options: { signal?: AbortSignal; ignoreUnauthorized?: boolean } = {}) =>
    api.get<AuthResponse>('/admin/auth/me', options),
  logout: () => api.post<void>('/admin/auth/logout', undefined, { ignoreUnauthorized: true }),
  /** Parolni tiklash: login → Telegram'dagi 6 xonali kod → yangi parol */
  passwordReset: {
    request: (login: string) =>
      api.post<ResetRequestResponse>('/admin/auth/password-reset/request', { login }, { ignoreUnauthorized: true }),
    verify: (login: string, code: string) =>
      api.post<ResetVerifyResponse>('/admin/auth/password-reset/verify', { login, code }, { ignoreUnauthorized: true }),
    confirm: (input: ResetConfirmInput) =>
      api.post<ResetConfirmResponse>('/admin/auth/password-reset/confirm', input, { ignoreUnauthorized: true }),
  },
};
