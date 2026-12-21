import { vi } from 'vitest';
import type { AdminAccount } from '@/api/admins';
import type { AuditDetail } from '@/api/audit-log';
import type { AllSettings, MetaCapiOverview, MetaFeedStatus, TelegramSettings } from '@/api/settings';
import type { FakeApiState } from './fake-api';

/**
 * Sozlamalar, adminlar va jurnal API'sining soxta nusxasi (apps/api/src/settings, notifications, meta, feeds, admins,
 * audit bilan bir xil shakl va qoidalar). `installFakeApi` dan keyin o'rnatiladi; boshqa so'rovlar unga o'tadi.
 * Tokenlar hech qachon javobda qaytmaydi — faqat `set` va oxirgi 4 belgi.
 */

export interface FakeSettingsState {
  settings: AllSettings;
  telegram: TelegramSettings;
  admins: AdminAccount[];
  capi: MetaCapiOverview;
  feed: MetaFeedStatus;
  audit: AuditDetail[];
  /** `METHOD /path?query {body}` */
  calls: string[];
  /** «Test xabar» natijasi */
  telegramTest: 'ok' | 'bad-token' | 'bad-chat' | 'unavailable';
  /** «Test hodisa»dan keyin Meta: qabul qiladi / rad etadi / javob bermaydi */
  metaTest: 'ok' | 'fail' | 'silent';
  /** Yuborilgan test hodisalar (`/track/meta` tanasi) */
  tracked: unknown[];
  /** Saqlashda shu bo'limlar 500 qaytaradi */
  failSections: Set<string>;
  /** Eksport so'rovlari (filtr) */
  exports: URLSearchParams[];
  exportTooLarge: boolean;
  /** Feed hech qachon yasalmagan va hozir ham yasalmayapti — `GET /admin/feeds/meta` 503 */
  feedUnavailable: boolean;
}

/** Testdagi soxta tokenlar (haqiqiy emas) */
export const SAVED_CAPI_TOKEN_HINT = '…Zx9Q';
export const SAVED_BOT_TOKEN_HINT = '…AbCd';

const json = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const apiError = (status: number, code: string, message: string, extra: object = {}) =>
  json(status, { statusCode: status, code, message, path: '/', requestId: 'test', timestamp: '', ...extra });

const validation = (field: string, message: string) =>
  apiError(400, 'VALIDATION_ERROR', message, { fields: [{ field, message }] });

const clone = <T>(value: T): T => structuredClone(value);
const hint = (token: string) => `…${token.slice(-4)}`;

export function defaultSettings(): AllSettings {
  return {
    shop: {
      name: 'Tarvuz market',
      phone: '+998712000000',
      telegram: 'nafis_uz',
      instagram: 'nafis.uz',
      facebook: null,
      youtube: null,
      tiktok: null,
      address: { uz: 'Toshkent, Chilonzor 9', ru: null },
      workingHours: { uz: 'Har kuni 9:00–21:00', ru: 'Ежедневно 9:00–21:00' },
    },
    delivery: {
      tashkentCity: 25_000,
      tashkentRegion: 35_000,
      otherRegions: null,
      freeFrom: 500_000,
      pickupAddress: null,
    },
    deliveryTerms: {
      uz: {
        type: 'doc',
        content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Toʻlov qabul qilinganda' }] }],
      },
      ru: null,
    },
    meta: {
      pixelId: '123456789012345',
      domainVerification: null,
      testEventCode: 'TEST12345',
      capiToken: { set: true, hint: SAVED_CAPI_TOKEN_HINT, unreadable: false },
    },
    languages: { ruEnabled: true },
    seo: { seoTitleUz: null, seoTitleRu: null, seoDescriptionUz: null, seoDescriptionRu: null },
  };
}

export function defaultTelegram(): TelegramSettings {
  return {
    botToken: { set: true, hint: SAVED_BOT_TOKEN_HINT, unreadable: false, source: 'settings' },
    botUsername: 'nafis_bot',
    chatId: '-1001234567890',
    chatTitle: 'Tarvuz market buyurtmalar',
    notifyNewOrder: true,
    notifyLowStock: false,
    lowStockThreshold: 3,
    status: { state: 'OK', lastSuccessAt: '2026-12-08T05:00:00.000Z', error: null },
  };
}

export function defaultAdmins(): AdminAccount[] {
  return [
    {
      id: 1,
      login: 'admin',
      fullName: 'Administrator',
      role: 'ADMIN',
      isActive: true,
      telegramChatId: '123456789',
      telegramConnected: true,
      lastLoginAt: '2026-12-08T06:00:00.000Z',
      createdAt: '2026-10-01T06:00:00.000Z',
    },
    {
      id: 2,
      login: 'menejer',
      fullName: 'Menejer Olimova',
      role: 'MANAGER',
      isActive: true,
      telegramChatId: null,
      telegramConnected: false,
      lastLoginAt: null,
      createdAt: '2026-11-10T04:15:00.000Z',
    },
  ];
}

function defaultCapi(): MetaCapiOverview {
  return {
    configured: true,
    testEventCode: 'TEST12345',
    status: { state: 'OK', kind: null, message: null, since: null, lastSuccessAt: '2026-12-08T04:00:00.000Z' },
    queue: { waiting: 0, delayed: 0, active: 0, failed: 0 },
    failed: [],
  };
}

function defaultFeed(): MetaFeedStatus {
  return {
    url: 'http://localhost:3000/feeds/meta.xml',
    published: 48,
    items: 48,
    excludedCount: 0,
    excluded: [],
    generatedAt: '2026-12-08T05:00:00.000Z',
    stale: false,
    error: null,
  };
}

/** Jurnal yozuvi (o'zgarishlar bilan) */
/** O'z parolini almashtirish testlari uchun «joriy parol» */
export const FAKE_OWN_PASSWORD = 'joriy-parol-1';

export function makeAudit(id: number, patch: Partial<AuditDetail> = {}): AuditDetail {
  return {
    id,
    createdAt: new Date(Date.UTC(2026, 11, 8, 6, 0) - id * 3_600_000).toISOString(),
    actor: { type: 'ADMIN', id: 1, name: 'Administrator' },
    action: 'setting.update',
    actionLabel: 'Sozlamani oʻzgartirdi',
    section: 'setting',
    sectionLabel: 'Sozlamalar',
    entity: { id: 'shop', label: 'Doʻkon' },
    summary: `Telefon: +998 71 200 00 0${id % 10} → +998 71 200 00 00`,
    changes: { phone: { old: `+99871200000${id % 10}`, new: '+998712000000' } },
    ip: '127.0.0.1',
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131.0 Safari/537.36',
    ...patch,
  };
}

const SECTIONS: Record<string, string> = {
  product: 'Mahsulotlar',
  order: 'Buyurtmalar',
  setting: 'Sozlamalar',
  admin: 'Adminlar',
  auth: 'Kirish',
};

const LIST_KEYS = new Set([
  'actorId',
  'actorType',
  'section',
  'action',
  'entityId',
  'from',
  'to',
  'q',
  'page',
  'pageSize',
]);

/** Toshkent kuni (UTC+5) */
const tashkentDay = (iso: string) => new Date(Date.parse(iso) + 5 * 3_600_000).toISOString().slice(0, 10);

function filterAudit(items: AuditDetail[], params: URLSearchParams) {
  const actorId = params.get('actorId');
  const actorType = params.get('actorType');
  const section = params.get('section');
  const from = params.get('from');
  const to = params.get('to');
  return items.filter(
    (item) =>
      (!actorId || item.actor.id === Number(actorId)) &&
      (!actorType || item.actor.type === actorType) &&
      (!section || item.section === section) &&
      (!from || tashkentDay(item.createdAt) >= from) &&
      (!to || tashkentDay(item.createdAt) <= to),
  );
}

const listView = (item: AuditDetail) => {
  const { userAgent: _userAgent, ...rest } = item;
  return rest;
};

export function installFakeSettings(
  api: FakeApiState,
  initial: Partial<Pick<FakeSettingsState, 'settings' | 'telegram' | 'admins' | 'audit'>> = {},
): FakeSettingsState {
  const state: FakeSettingsState = {
    settings: initial.settings ?? defaultSettings(),
    telegram: initial.telegram ?? defaultTelegram(),
    admins: initial.admins ?? defaultAdmins(),
    capi: defaultCapi(),
    feed: defaultFeed(),
    audit: initial.audit ?? [],
    calls: [],
    telegramTest: 'ok',
    metaTest: 'ok',
    tracked: [],
    failSections: new Set(),
    exports: [],
    exportTooLarge: false,
    feedUnavailable: false,
  };
  const base = globalThis.fetch;
  let nextAdminId = Math.max(0, ...state.admins.map((admin) => admin.id)) + 1;
  let pendingMeta = false;

  const activeAdmins = () => state.admins.filter((admin) => admin.role === 'ADMIN' && admin.isActive);

  const patchMeta = (body: Record<string, unknown>): Response => {
    const meta = state.settings.meta;
    if ('pixelId' in body && body.pixelId !== null && !/^\d{10,20}$/.test(String(body.pixelId))) {
      return validation('pixelId', 'Pixel ID — 10–20 ta raqam (Events Managerʼdan)');
    }
    if ('capiToken' in body && body.capiToken !== null && !/^\S{20,500}$/.test(String(body.capiToken))) {
      return validation('capiToken', 'Token notoʻgʻri koʻrinishda — Events Managerʼdan qayta nusxalang');
    }
    for (const key of ['pixelId', 'domainVerification', 'testEventCode'] as const) {
      if (key in body) meta[key] = body[key] as string | null;
    }
    if ('capiToken' in body) {
      const token = body.capiToken as string | null;
      meta.capiToken = token
        ? { set: true, hint: hint(token), unreadable: false }
        : { set: false, hint: null, unreadable: false };
    }
    state.capi.configured = Boolean(meta.pixelId && meta.capiToken.set);
    state.capi.testEventCode = meta.testEventCode;
    return json(200, clone(meta));
  };

  const patchShop = (body: Record<string, unknown>): Response => {
    if ('phone' in body && body.phone !== null) {
      const digits = String(body.phone).replace(/\D/g, '');
      const local = digits.length === 12 && digits.startsWith('998') ? digits.slice(3) : digits;
      if (local.length !== 9) return validation('phone', 'Telefon raqam notoʻgʻri: +998 XX XXX XX XX');
      body.phone = `+998${local}`;
    }
    Object.assign(state.settings.shop, body);
    return json(200, clone(state.settings.shop));
  };

  const handleSettings = (path: string, method: string, body: Record<string, unknown>): Response | null => {
    if (path === '/admin/settings' && method === 'GET') return json(200, clone(state.settings));

    if (path === '/admin/settings/telegram' && method === 'GET') return json(200, clone(state.telegram));
    if (path === '/admin/settings/telegram' && method === 'PATCH') {
      if (state.failSections.has('telegram')) return apiError(500, 'INTERNAL', 'Serverda xato');
      if ('botToken' in body) {
        const token = body.botToken as string | null;
        state.telegram.botToken = token
          ? { set: true, hint: hint(token), unreadable: false, source: 'settings' }
          : { set: false, hint: null, unreadable: false, source: null };
      }
      for (const key of ['chatId', 'notifyNewOrder', 'notifyLowStock'] as const) {
        if (key in body) (state.telegram as unknown as Record<string, unknown>)[key] = body[key];
      }
      return json(200, clone(state.telegram));
    }
    if (path === '/admin/settings/telegram/test' && method === 'POST') {
      if (state.telegramTest === 'unavailable') {
        return apiError(502, 'TELEGRAM_UNAVAILABLE', 'Telegram javob bermadi. Birozdan keyin urinib koʻring');
      }
      if (state.telegramTest === 'bad-token') {
        return apiError(400, 'TELEGRAM_REJECTED', 'Bot tokeni notoʻgʻri', {
          fields: [{ field: 'botToken', message: 'Telegram bu tokenni qabul qilmadi' }],
        });
      }
      if (state.telegramTest === 'bad-chat') {
        return apiError(400, 'TELEGRAM_REJECTED', 'Guruh topilmadi', {
          fields: [{ field: 'chatId', message: 'Bot bu guruhga qoʻshilmagan yoki chat ID notoʻgʻri' }],
        });
      }
      state.telegram.status = { state: 'OK', lastSuccessAt: new Date().toISOString(), error: null };
      return json(200, {
        ok: true,
        bot: { username: state.telegram.botUsername },
        chat: { id: String(body.chatId ?? state.telegram.chatId), title: state.telegram.chatTitle, type: 'supergroup' },
      });
    }

    const section = /^\/admin\/settings\/(\w+)$/.exec(path)?.[1];
    if (section && method === 'PATCH') {
      if (state.failSections.has(section)) return apiError(500, 'INTERNAL', 'Serverda xato');
      if (section === 'meta') return patchMeta(body);
      if (section === 'shop') return patchShop(body);
      if (section === 'delivery' || section === 'deliveryTerms' || section === 'languages' || section === 'seo') {
        Object.assign(state.settings[section], body);
        return json(200, clone(state.settings[section]));
      }
      return apiError(404, 'NOT_FOUND', 'Topilmadi');
    }

    if (path === '/admin/meta/capi' && method === 'GET') {
      if (pendingMeta && state.metaTest !== 'silent') {
        pendingMeta = false;
        if (state.metaTest === 'ok')
          state.capi.status = { ...state.capi.status, lastSuccessAt: new Date().toISOString() };
        else {
          state.capi.status = {
            state: 'FAILING',
            kind: 'TOKEN',
            message: 'Invalid OAuth access token',
            since: new Date().toISOString(),
            lastSuccessAt: state.capi.status.lastSuccessAt,
          };
        }
      }
      return json(200, clone(state.capi));
    }
    if (path === '/admin/meta/capi/retry' && method === 'POST') {
      const retried = state.capi.failed.length;
      state.capi.failed = [];
      state.capi.queue.failed = 0;
      return json(200, { retried, expired: 0 });
    }
    if (path === '/admin/feeds/meta' && method === 'GET') {
      return state.feedUnavailable
        ? apiError(503, 'FEED_UNAVAILABLE', 'Katalog vaqtincha tayyorlanmadi — keyinroq qayta urinib koʻring')
        : json(200, clone(state.feed));
    }
    return null;
  };

  const handleAdmins = (path: string, method: string, body: Record<string, unknown>): Response | null => {
    if (path === '/admin/admins' && method === 'GET') return json(200, clone(state.admins));
    if (path === '/admin/admins' && method === 'POST') {
      const login = String(body.login ?? '');
      if (state.admins.some((admin) => admin.login === login)) {
        return apiError(409, 'LOGIN_TAKEN', 'Bu login band', {
          fields: [{ field: 'login', message: 'Bu login band' }],
        });
      }
      const admin: AdminAccount = {
        id: nextAdminId++,
        login,
        fullName: String(body.fullName),
        role: body.role === 'ADMIN' ? 'ADMIN' : 'MANAGER',
        isActive: true,
        telegramChatId: (body.telegramChatId as string | null | undefined) ?? null,
        telegramConnected: false,
        lastLoginAt: null,
        createdAt: new Date().toISOString(),
      };
      state.admins.push(admin);
      return json(201, clone(admin));
    }
    const match = /^\/admin\/admins\/(\d+)(\/password)?$/.exec(path);
    if (!match) return null;
    const admin = state.admins.find((item) => item.id === Number(match[1]));
    if (!admin) return apiError(404, 'NOT_FOUND', 'Admin topilmadi');
    const last = admin.role === 'ADMIN' && admin.isActive && activeAdmins().length === 1;
    if (match[2] && method === 'PUT') return json(200, { closedSessions: 1 });
    if (method === 'PATCH') {
      const demote = (body.role === 'MANAGER' || body.isActive === false) && last;
      if (demote)
        return apiError(409, 'LAST_ADMIN', 'Oxirgi Administratorni bloklab yoki rolini oʻzgartirib boʻlmaydi');
      Object.assign(admin, body);
      return json(200, clone(admin));
    }
    if (method === 'DELETE') {
      if (admin.id === (api.me as { id: number }).id)
        return apiError(409, 'CANNOT_DELETE_SELF', 'Oʻzingizni oʻchira olmaysiz');
      if (last) return apiError(409, 'LAST_ADMIN', 'Oxirgi Administratorni oʻchirib boʻlmaydi');
      state.admins = state.admins.filter((item) => item !== admin);
      return new Response(null, { status: 204 });
    }
    return null;
  };

  const handleAudit = (url: URL, method: string): Response | null => {
    const path = url.pathname;
    if (method !== 'GET' || !path.startsWith('/admin/audit-logs')) return null;
    if (path === '/admin/audit-logs/meta') {
      return json(200, {
        actors: [
          { type: 'SYSTEM', id: null, name: 'Tizim', login: null, deleted: false },
          ...state.admins.map((admin) => ({
            type: 'ADMIN',
            id: admin.id,
            name: admin.fullName,
            login: admin.login,
            deleted: false,
          })),
          { type: 'ADMIN', id: 9, name: 'Eski menejer', login: 'eski', deleted: true },
        ],
        sections: Object.entries(SECTIONS).map(([value, label]) => ({ value, label })),
        actions: [],
      });
    }
    const unknown = [...url.searchParams.keys()].filter((key) => !LIST_KEYS.has(key));
    if (unknown.length) return apiError(400, 'VALIDATION_ERROR', `Nomaʼlum maydon: ${unknown.join(', ')}`);
    if (path === '/admin/audit-logs/export') {
      state.exports.push(url.searchParams);
      if (state.exportTooLarge) {
        return apiError(400, 'EXPORT_TOO_LARGE', 'Yozuvlar juda koʻp (60 000). Sana oraligʻini qisqartiring', {
          details: { total: 60_000, limit: 50_000 },
        });
      }
      return new Response(new Blob(['xlsx']), {
        status: 200,
        headers: { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
      });
    }
    if (path === '/admin/audit-logs') {
      const page = Number(url.searchParams.get('page') ?? 1);
      const pageSize = Number(url.searchParams.get('pageSize') ?? 50);
      const rows = filterAudit(state.audit, url.searchParams);
      return json(200, {
        items: rows.slice((page - 1) * pageSize, page * pageSize).map(listView),
        total: rows.length,
        page,
        pageSize,
      });
    }
    const id = /^\/admin\/audit-logs\/(\d+)$/.exec(path)?.[1];
    const item = state.audit.find((row) => row.id === Number(id));
    return item ? json(200, clone(item)) : apiError(404, 'NOT_FOUND', 'Yozuv topilmadi');
  };

  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(String(input));
    const method = init.method ?? 'GET';
    const path = url.pathname;
    const body = (typeof init.body === 'string' ? JSON.parse(init.body) : {}) as Record<string, unknown>;

    if (path === '/track/meta' && method === 'POST') {
      state.calls.push(`POST /track/meta ${JSON.stringify(body)}`);
      state.tracked.push(body);
      if (!state.capi.configured) return json(200, { accepted: false, reason: 'not_configured' });
      pendingMeta = true;
      return json(202, { accepted: true });
    }

    if (path === '/admin/auth/change-password' && method === 'POST') {
      state.calls.push(`POST ${path}`); // tana (parollar) yozilmaydi
      if (body.currentPassword !== FAKE_OWN_PASSWORD) {
        return apiError(400, 'WRONG_PASSWORD', 'Joriy parol notoʻgʻri', {
          fields: [{ field: 'currentPassword', message: 'Joriy parol notoʻgʻri' }],
        });
      }
      return json(200, { closedSessions: 2 });
    }

    const owned =
      path.startsWith('/admin/settings') ||
      path.startsWith('/admin/meta/') ||
      path === '/admin/feeds/meta' ||
      path.startsWith('/admin/admins') ||
      path.startsWith('/admin/audit-logs');
    if (!owned || typeof api.me !== 'object' || api.me === null) return base(input, init);
    state.calls.push(`${method} ${path}${url.search}${typeof init.body === 'string' ? ` ${init.body}` : ''}`);
    if (api.me.role !== 'ADMIN') return apiError(403, 'FORBIDDEN', 'Bu amal uchun ruxsat yoʻq');
    return (
      handleSettings(path, method, body) ??
      handleAdmins(path, method, body) ??
      handleAudit(url, method) ??
      base(input, init)
    );
  });
  return state;
}
