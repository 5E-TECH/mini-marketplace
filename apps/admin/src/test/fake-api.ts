import { vi } from 'vitest';
import type { AdminAlert, NewOrdersDelivery } from '@/api/alerts';
import type { Admin } from '@/api/types';

export const ADMIN: Admin = { id: 1, login: 'admin', fullName: 'Administrator', role: 'ADMIN' };
export const MANAGER: Admin = { id: 2, login: 'menejer', fullName: 'Menejer Olimova', role: 'MANAGER' };
/** Testdagi soxta parol (haqiqiy hisob emas) */
export const TEST_PASSWORD = 'test-parol-1';

export interface FakeApiState {
  /** Kirgan admin; `null` — sessiya yo'q; `'down'` — server ishlamayapti (fetch tashlaydi) */
  me: Admin | null | 'down';
  /** Sessiya muddati tugagan bo'lsa 401 kodi SESSION_EXPIRED */
  expired: boolean;
  newOrders: number;
  activePromotions: number;
  /** `GET /admin/alerts` javobi (ikkala rolga); `'down'` — 500 */
  alerts: AdminAlert[] | 'down';
  /** `GET /admin/alerts/telegram` — yangi buyurtma xabari guruhga boryaptimi (Buyurtmalar sarlavhasi) */
  telegram: NewOrdersDelivery;
  calls: string[];
}

const json = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const error = (status: number, code: string, message: string, extra: object = {}) =>
  json(status, { statusCode: status, code, message, path: '/', requestId: 'test', timestamp: '', ...extra });

/** `fetch` o'rniga API'ning soxta nusxasi (apps/api javoblari shaklida). */
export function installFakeApi(initial: Partial<Omit<FakeApiState, 'calls'>> = {}): FakeApiState {
  const state: FakeApiState = {
    me: null,
    expired: false,
    newOrders: 0,
    activePromotions: 0,
    alerts: [],
    telegram: 'ON',
    ...initial,
    calls: [],
  };

  const fetchMock = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(String(input));
    const method = init.method ?? 'GET';
    state.calls.push(`${method} ${url.pathname}${url.search}`);
    if (state.me === 'down') throw new TypeError('Failed to fetch');

    if (url.pathname === '/admin/auth/login' && method === 'POST') {
      const body = JSON.parse(String(init.body)) as { login: string; password: string };
      if (body.password !== TEST_PASSWORD) {
        return error(401, 'INVALID_CREDENTIALS', "Login yoki parol noto'g'ri", { details: { remainingAttempts: 4 } });
      }
      state.me = body.login === 'menejer' ? MANAGER : ADMIN;
      state.expired = false;
      return json(200, { admin: state.me, session: { remember: true, expiresAt: '2026-12-31T00:00:00.000Z' } });
    }

    if (!state.me) {
      return state.expired
        ? error(401, 'SESSION_EXPIRED', 'Sessiya tugagan. Qaytadan kiring')
        : error(401, 'UNAUTHORIZED', 'Avval tizimga kiring');
    }

    if (url.pathname === '/admin/auth/me') return json(200, { admin: state.me, session: null });
    if (url.pathname === '/admin/auth/logout' && method === 'POST') {
      state.me = null;
      return new Response(null, { status: 204 });
    }
    if (url.pathname === '/admin/orders') {
      return json(200, {
        items: [],
        page: 1,
        pageSize: 1,
        total: state.newOrders,
        statusCounts: {
          all: state.newOrders,
          NEW: state.newOrders,
          CONFIRMED: 0,
          SHIPPED: 0,
          DELIVERED: 0,
          CANCELLED: 0,
        },
      });
    }
    if (url.pathname === '/admin/alerts') {
      return state.alerts === 'down' ? error(500, 'INTERNAL', 'Server xatosi') : json(200, state.alerts);
    }
    if (url.pathname === '/admin/alerts/telegram') return json(200, { newOrders: state.telegram });
    if (url.pathname === '/admin/promotions') {
      return json(200, {
        items: [],
        statusCounts: { all: 5, SCHEDULED: 1, ACTIVE: state.activePromotions, ENDED: 1, DISABLED: 1 },
      });
    }
    return error(404, 'NOT_FOUND', 'Topilmadi');
  });

  vi.stubGlobal('fetch', fetchMock);
  return state;
}

/**
 * Keyingi mos so'rovni ushlab turadi (server osilib qolgan holat). Qolgan so'rovlar odatdagidek ketadi.
 * `release()` — soxta API hozir nima qaytarsa, shu bilan; `respond()` — berilgan javob; `fail()` — tarmoq xatosi.
 */
export function holdNextRequest(match: (url: URL) => boolean) {
  const realFetch = globalThis.fetch;
  let held: {
    input: RequestInfo | URL;
    init?: RequestInit;
    resolve(r: Response): void;
    reject(e: unknown): void;
  } | null = null;
  vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
    if (held === null && match(new URL(String(input)))) {
      return new Promise<Response>((resolve, reject) => {
        held = { input, init, resolve, reject };
      });
    }
    return realFetch(input, init);
  });
  return {
    isHeld: () => held !== null,
    release: () => (held ? realFetch(held.input, held.init).then(held.resolve, held.reject) : Promise.resolve()),
    respond: (response: Response) => held?.resolve(response),
    fail: (error: unknown = new TypeError('Failed to fetch')) => held?.reject(error),
  };
}

/** `/admin/auth/me` ning muvaffaqiyatli javobi (eski, osilib qolgan so'rov uchun) */
export function meResponse(admin: Admin): Response {
  return json(200, { admin, session: null });
}
