import { vi } from 'vitest';
import { installFakeApi, TEST_PASSWORD, type FakeApiState } from './fake-api';

/** Testdagi Telegram kodi (haqiqiy kod emas) */
export const TEST_RESET_CODE = '482120';
const TEST_RESET_TOKEN = 'test-reset-token-0123456789abcdef';
const LOCK_SECONDS = 900;
const MAX_FAILURES = 5;
const RESEND_SECONDS = 45;
const CODE_ATTEMPTS = 5;

export interface FakeAuthState {
  api: FakeApiState;
  /** Login bo'yicha noto'g'ri urinishlar (5 tasi — blok) */
  failures: Map<string, number>;
  /** Parolni tiklagan loginlar — yangi parol */
  passwords: Map<string, string>;
  /** Kod so'ralgan login va qolgan urinishlar */
  codes: Map<string, { attempts: number }>;
  /** Kod so'rash yaqinda bo'lgan loginlar — keyingisi 429 */
  cooldown: Set<string>;
  /** Yuborilgan so'rov tanalari (`POST /admin/auth/...` bo'yicha) */
  bodies: { path: string; body: Record<string, unknown> }[];
  /** Shu yo'lga keyingi so'rov — shu javob bilan (masalan, server ishlamay qoldi) */
  failNext?: { path: string; status: number; body?: object };
}

const json = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const error = (status: number, code: string, message: string, extra: object = {}) =>
  json(status, { statusCode: status, code, message, path: '/', requestId: 'test', timestamp: '', ...extra });

/**
 * `installFakeApi` ustidan: kirish bloki (5 xato → 429) va parolni tiklash (apps/api/src/auth javoblari shaklida).
 * Kirishning qolgani (to'g'ri parol, sessiya) — `installFakeApi` ning o'zida.
 */
export function installFakeAuthApi(initial: Parameters<typeof installFakeApi>[0] = {}): FakeAuthState {
  const api = installFakeApi(initial);
  const base = globalThis.fetch;
  const state: FakeAuthState = {
    api,
    failures: new Map(),
    passwords: new Map(),
    codes: new Map(),
    cooldown: new Set(),
    bodies: [],
  };

  const fetchMock = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(String(input));
    const method = init.method ?? 'GET';
    if (method !== 'POST' || !url.pathname.startsWith('/admin/auth/') || url.pathname === '/admin/auth/logout') {
      return base(input, init);
    }
    const body = JSON.parse(String(init.body ?? '{}')) as Record<string, unknown>;
    state.bodies.push({ path: url.pathname, body });
    if (state.failNext?.path === url.pathname) {
      const { status, body: failBody } = state.failNext;
      state.failNext = undefined;
      api.calls.push(`${method} ${url.pathname}`);
      return json(
        status,
        failBody ?? { statusCode: status, code: 'SERVICE_UNAVAILABLE', message: 'Server ishlamayapti' },
      );
    }
    const login = String(body.login ?? '')
      .trim()
      .toLowerCase();

    if (url.pathname === '/admin/auth/login') {
      const failures = state.failures.get(login) ?? 0;
      if (failures >= MAX_FAILURES) {
        api.calls.push(`${method} ${url.pathname}`);
        return error(429, 'LOGIN_LOCKED', "5 marta noto'g'ri urinish. Kirish 15 daqiqaga bloklandi", {
          details: { retryAfterSeconds: LOCK_SECONDS },
        });
      }
      const expected = state.passwords.get(login) ?? TEST_PASSWORD;
      if (body.password === expected) {
        state.failures.delete(login);
        // Asosiy soxta API faqat TEST_PASSWORD ni taniydi
        return base(input, { ...init, body: JSON.stringify({ ...body, password: TEST_PASSWORD }) });
      }
      api.calls.push(`${method} ${url.pathname}`);
      const count = failures + 1;
      state.failures.set(login, count);
      if (count >= MAX_FAILURES) {
        return error(429, 'LOGIN_LOCKED', "5 marta noto'g'ri urinish. Kirish 15 daqiqaga bloklandi", {
          details: { retryAfterSeconds: LOCK_SECONDS },
        });
      }
      return error(401, 'INVALID_CREDENTIALS', "Login yoki parol noto'g'ri", {
        details: { remainingAttempts: MAX_FAILURES - count },
      });
    }

    api.calls.push(`${method} ${url.pathname}`);
    if (url.pathname === '/admin/auth/password-reset/request') {
      if (state.cooldown.has(login)) {
        return error(429, 'RESET_COOLDOWN', "Kodni qayta so'rash uchun 30 soniya kuting", {
          details: { retryAfterSeconds: 30 },
        });
      }
      state.cooldown.add(login);
      state.codes.set(login, { attempts: CODE_ATTEMPTS });
      return json(200, {
        message: "Agar bu login mavjud va Telegram ulangan bo'lsa, «Tarvuz market admin» botidan 6 xonali kod keladi.",
        codeTtlSeconds: 600,
        resendAfterSeconds: RESEND_SECONDS,
      });
    }
    if (url.pathname === '/admin/auth/password-reset/verify') {
      const record = state.codes.get(login);
      if (!record) {
        return error(400, 'INVALID_RESET_CODE', "Kod muddati o'tgan yoki so'ralmagan. Yangi kod so'rang", {
          details: { remainingAttempts: 0 },
        });
      }
      if (body.code === TEST_RESET_CODE) {
        state.codes.delete(login);
        return json(200, { resetToken: `${TEST_RESET_TOKEN}:${login}`, expiresInSeconds: 600 });
      }
      record.attempts -= 1;
      if (record.attempts <= 0) state.codes.delete(login);
      return error(400, 'INVALID_RESET_CODE', `Kod noto'g'ri. Yana ${record.attempts} ta urinish qoldi`, {
        details: { remainingAttempts: Math.max(record.attempts, 0) },
      });
    }
    if (url.pathname === '/admin/auth/password-reset/confirm') {
      const token = String(body.resetToken ?? '');
      if (!token.startsWith(`${TEST_RESET_TOKEN}:`)) {
        return error(400, 'INVALID_RESET_TOKEN', 'Tiklash muddati tugagan yoki havola ishlatilgan. Qaytadan boshlang');
      }
      const owner = token.slice(TEST_RESET_TOKEN.length + 1);
      if (body.newPassword === (state.passwords.get(owner) ?? TEST_PASSWORD)) {
        return error(400, 'VALIDATION_ERROR', "Ma'lumotlar noto'g'ri to'ldirilgan", {
          fields: [{ field: 'newPassword', message: 'Yangi parol eskisidan farq qilishi kerak' }],
        });
      }
      state.passwords.set(owner, String(body.newPassword));
      return json(200, { message: 'Parol yangilandi. Endi yangi parol bilan kiring', closedSessions: 1 });
    }
    return error(404, 'NOT_FOUND', 'Topilmadi');
  });

  vi.stubGlobal('fetch', fetchMock);
  return state;
}

/** Testlarda: bitta yo'lga ketgan so'rovlar soni */
export const countCalls = (state: FakeAuthState, path: string) =>
  state.api.calls.filter((call) => call === `POST ${path}`).length;
