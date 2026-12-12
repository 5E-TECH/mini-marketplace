const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/** Sessiya cookie'si: HttpOnly, SameSite=Strict, faqat /admin yo'llariga yuboriladi. */
export const SESSION_COOKIE = 'nafis_admin';
export const SESSION_COOKIE_PATH = '/admin';

/**
 * Sessiya muddatlari. `idle` — harakatsizlik chegarasi (har so'rovda uzayadi),
 * `absolute` — qanday ishlatilmasin, shundan keyin qayta kirish kerak.
 */
export const SESSION_TTL = {
  /** «Eslab qolish» belgilanmagan: brauzer yopilsa cookie o'chadi */
  default: { idleMs: 12 * HOUR_MS, absoluteMs: DAY_MS },
  /** «Eslab qolish»: brauzer yopilib ochilsa ham kirgan holat */
  remember: { idleMs: 7 * DAY_MS, absoluteMs: 30 * DAY_MS },
} as const;

/** `last_used_at` har so'rovda emas, shuncha vaqtda bir marta yangilanadi */
export const SESSION_TOUCH_INTERVAL_MS = 5 * MINUTE_MS;

/** 5 ta noto'g'ri urinish → 15 daqiqa blok (login bo'yicha, login bormi-yo'qmi farqsiz) */
export const LOGIN_MAX_FAILURES = 5;
export const LOGIN_LOCK_SECONDS = 15 * 60;

/** Bitta IP'dan kirish so'rovlari chegarasi (parol tanlashga qarshi) */
export const LOGIN_IP_LIMIT = { limit: 30, windowSeconds: 15 * 60 };
export const RESET_IP_LIMIT = { limit: 10, windowSeconds: 15 * 60 };

/** Parol tiklash: 6 xonali kod, 10 daqiqa, 5 urinish, qayta yuborish 45 soniyadan keyin */
export const RESET_CODE_TTL_SECONDS = 10 * 60;
export const RESET_CODE_MAX_ATTEMPTS = 5;
export const RESET_RESEND_SECONDS = 45;
/** Kod tasdiqlangach yangi parolni kiritish uchun vaqt */
export const RESET_TOKEN_TTL_SECONDS = 10 * 60;

export const AuthErrorCode = {
  InvalidCredentials: 'INVALID_CREDENTIALS',
  LoginLocked: 'LOGIN_LOCKED',
  /** Bloklangan admin to'g'ri parol yozdi (403) */
  AccountBlocked: 'ACCOUNT_BLOCKED',
  SessionExpired: 'SESSION_EXPIRED',
  CsrfOrigin: 'CSRF_ORIGIN',
  WrongPassword: 'WRONG_PASSWORD',
  ResetCooldown: 'RESET_COOLDOWN',
  InvalidResetCode: 'INVALID_RESET_CODE',
  InvalidResetToken: 'INVALID_RESET_TOKEN',
} as const;
