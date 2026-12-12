import { vi } from 'vitest';
import type { OrderDetails, OrderItem, OrderListItem, OrderSource, OrderStatus } from '@/api/orders';
import type { FakeApiState } from './fake-api';

/**
 * Buyurtmalar API'sining soxta nusxasi (apps/api/src/orders bilan bir xil shakl va qoidalar): ro'yxat (holat, sana —
 * Toshkent kuni, manba, utm_source, qidiruv — ism / telefonning oxirgi raqamlari / raqam; sahifalash, holat sonlari,
 * summa), tafsilot, PATCH (versiya, ruxsat etilgan o'tishlar, bekor qilish sababi, qoldiq ayirish/qaytarish, tarix),
 * Excel. `installFakeApi` dan keyin o'rnatiladi; boshqa so'rovlar unga o'tadi (kirish, 401 va h.k.).
 */

export type FakeOrder = Omit<
  OrderDetails,
  'samePhoneOrders' | 'allowedTransitions' | 'number' | 'statusLabel' | 'sourceLabel' | 'utm'
>;

const STATUS_LABELS: Record<OrderStatus, string> = {
  NEW: 'Yangi',
  CONFIRMED: 'Tasdiqlandi',
  SHIPPED: 'Yuborildi',
  DELIVERED: 'Yetkazildi',
  CANCELLED: 'Bekor qilindi',
};
const SOURCE_LABELS: Record<OrderSource, string> = {
  CART: 'Savat',
  ONE_CLICK: 'Bir klikda',
  ORDER_PAGE: 'Buyurtma sahifasi',
};
const TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  NEW: ['CONFIRMED', 'CANCELLED'],
  CONFIRMED: ['SHIPPED', 'CANCELLED'],
  SHIPPED: ['DELIVERED', 'CANCELLED'],
  DELIVERED: [],
  CANCELLED: [],
};
const DEDUCTED: OrderStatus[] = ['CONFIRMED', 'SHIPPED', 'DELIVERED'];

const utmLabel = (order: FakeOrder) =>
  !order.utmSource
    ? "To'g'ridan-to'g'ri"
    : order.utmCampaign
      ? `${order.utmSource} / ${order.utmCampaign}`
      : order.utmSource;

/** Toshkent kuni (UTC+5) */
const tashkentDay = (iso: string) => new Date(Date.parse(iso) + 5 * 3_600_000).toISOString().slice(0, 10);

export function makeItem(id: number, patch: Partial<OrderItem> = {}): OrderItem {
  const unitPrice = patch.unitPrice ?? 189_000;
  const quantity = patch.quantity ?? 1;
  return {
    id,
    productId: 100 + id,
    productSlug: `mahsulot-${100 + id}`,
    sku: `NF-${1000 + id}`,
    productName: `Mahsulot ${id}`,
    basePrice: unitPrice,
    unitPrice,
    quantity,
    lineTotal: unitPrice * quantity,
    stockDeducted: 0,
    ...patch,
  };
}

/** Buyurtma: id 1048 — «#1048»; vaqt — `createdAt` (sukut: 2026-11-30 00:00 UTC + id daqiqa — katta raqam yangiroq) */
export function makeOrder(id: number, patch: Partial<FakeOrder> = {}): FakeOrder {
  const items = patch.items ?? [makeItem(id * 10 + 1)];
  const subtotal = items.reduce((sum, item) => sum + item.lineTotal, 0);
  const deliveryFee = patch.deliveryFee === undefined ? 0 : patch.deliveryFee;
  const createdAt = patch.createdAt ?? new Date(Date.UTC(2026, 10, 30) + id * 60_000).toISOString();
  return {
    id,
    status: 'NEW',
    source: 'CART',
    locale: 'uz',
    customerName: `Mijoz ${id}`,
    customerPhone: `+9989012${String(id % 100_000).padStart(5, '0')}`,
    deliveryMethod: 'COURIER',
    address: 'Toshkent, Chilonzor tumani',
    comment: null,
    adminNote: null,
    cancelReason: null,
    version: 1,
    itemsTotal: items.reduce((sum, item) => sum + item.basePrice * item.quantity, 0),
    discount: items.reduce((sum, item) => sum + (item.basePrice - item.unitPrice) * item.quantity, 0),
    subtotal,
    deliveryFee,
    total: subtotal + (deliveryFee ?? 0),
    utmSource: null,
    utmMedium: null,
    utmCampaign: null,
    utmContent: null,
    utmTerm: null,
    fbclid: null,
    landingPath: null,
    referrer: null,
    createdAt,
    updatedAt: createdAt,
    confirmedAt: null,
    shippedAt: null,
    deliveredAt: null,
    cancelledAt: null,
    history: [
      { at: createdAt, actor: 'Mijoz', action: 'Buyurtma qabul qilindi', summary: `Jami: ${subtotal}; Manba: Savat` },
    ],
    ...patch,
    items,
  };
}

/** `count` ta buyurtma: #1001 … #(1000 + count), eng yangisi (eng katta raqam) birinchi */
export const makeOrders = (count: number, patch: (id: number, index: number) => Partial<FakeOrder> = () => ({})) =>
  Array.from({ length: count }, (_, index) => {
    const id = 1000 + count - index;
    return makeOrder(id, patch(id, index));
  });

export interface FakeOrdersState {
  orders: FakeOrder[];
  /** Mahsulot qoldig'i (productId → dona): tasdiqlashda ayriladi, bekor qilinsa qaytadi */
  stock: Map<number, number>;
  /** So'rovlar: `GET /admin/orders?…`, `PATCH /admin/orders/1048 {…}` */
  calls: string[];
  /** Yuborilgan Excel fayllari: filtr, qatorlar soni va «Jami» ustuni yig'indisi */
  exports: { query: URLSearchParams; rows: number; sum: number }[];
  /** Dashboard'dagi manbalar (Reklama filtri variantlari) */
  sources: string[];
}

const json = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const apiError = (status: number, code: string, message: string, extra: object = {}) =>
  json(status, { statusCode: status, code, message, path: '/', requestId: 'test', timestamp: '', ...extra });

const STRICT_FILTER = ['status', 'source', 'utmSource', 'from', 'to', 'q'];
const STRICT_LIST = new Set([...STRICT_FILTER, 'page', 'pageSize']);
const STRICT_EXPORT = new Set(STRICT_FILTER);

function filterOrders(orders: FakeOrder[], params: URLSearchParams, withStatus: boolean) {
  const status = params.get('status');
  const source = params.get('source');
  const utm = params.get('utmSource');
  const from = params.get('from');
  const to = params.get('to');
  const q = params.get('q')?.trim();
  const digits = q?.replace(/\D/g, '') ?? '';
  const onlyDigits = q ? /^[\d\s+()-]+$/.test(q) : false;
  return orders.filter((order) => {
    if (withStatus && status && order.status !== status) return false;
    if (source && order.source !== source) return false;
    if (utm && (utm === 'direct' ? order.utmSource !== null : order.utmSource !== utm)) return false;
    const day = tashkentDay(order.createdAt);
    if (from && day < from) return false;
    if (to && day > to) return false;
    if (q) {
      if (onlyDigits && digits) {
        const byId = digits.length <= 9 && order.id === Number(digits);
        if (!byId && !order.customerPhone.includes(digits)) return false;
      } else if (!order.customerName.toLowerCase().includes(q.toLowerCase())) {
        return false;
      }
    }
    return true;
  });
}

const listView = (order: FakeOrder): OrderListItem => ({
  id: order.id,
  number: order.id,
  createdAt: order.createdAt,
  status: order.status,
  statusLabel: STATUS_LABELS[order.status],
  customerName: order.customerName,
  customerPhone: order.customerPhone,
  total: order.total,
  source: order.source,
  sourceLabel: SOURCE_LABELS[order.source],
  utm: utmLabel(order),
  itemsCount: order.items.length,
  version: order.version,
});

function detailsView(order: FakeOrder, all: FakeOrder[]): OrderDetails {
  return {
    ...order,
    number: order.id,
    statusLabel: STATUS_LABELS[order.status],
    sourceLabel: SOURCE_LABELS[order.source],
    utm: utmLabel(order),
    items: order.items.map((item) => ({ ...item })),
    history: order.history.map((entry) => ({ ...entry })),
    allowedTransitions: TRANSITIONS[order.status].map((status) => ({ status, label: STATUS_LABELS[status] })),
    samePhoneOrders: all
      .filter((other) => other.customerPhone === order.customerPhone && other.id !== order.id)
      .slice(0, 5)
      .map((other) => ({
        number: other.id,
        createdAt: other.createdAt,
        status: other.status,
        statusLabel: STATUS_LABELS[other.status],
        total: other.total,
        sourceLabel: SOURCE_LABELS[other.source],
        possibleDuplicate: Math.abs(Date.parse(other.createdAt) - Date.parse(order.createdAt)) <= 10 * 60_000,
      })),
  };
}

const byNewest = (a: FakeOrder, b: FakeOrder) => b.createdAt.localeCompare(a.createdAt) || b.id - a.id;

interface UpdateBody {
  version?: number;
  status?: OrderStatus;
  cancelReason?: string;
  adminNote?: string | null;
}

export function installFakeOrders(
  api: FakeApiState,
  orders: FakeOrder[],
  options: { stock?: Map<number, number>; sources?: string[] } = {},
): FakeOrdersState {
  const state: FakeOrdersState = {
    orders,
    stock: options.stock ?? new Map(),
    calls: [],
    exports: [],
    sources: options.sources ?? ['instagram', 'facebook'],
  };
  const base = globalThis.fetch;

  const actor = () => (api.me && api.me !== 'down' ? api.me.fullName : 'Admin');

  const update = (order: FakeOrder, body: UpdateBody): Response => {
    if (typeof body.version !== 'number') {
      return apiError(400, 'VALIDATION_ERROR', "Ma'lumotlar noto'g'ri", {
        fields: [{ field: 'version', message: 'version majburiy' }],
      });
    }
    if (body.version !== order.version) {
      return apiError(409, 'VERSION_CONFLICT', "Bu buyurtmani boshqa menejer o'zgartirdi. Sahifani yangilang", {
        details: { currentVersion: order.version, status: order.status },
      });
    }
    const before = order.status;
    const status = body.status ?? before;
    const changes: string[] = [];
    if (status !== before) {
      if (!TRANSITIONS[before].includes(status)) {
        return apiError(
          400,
          'INVALID_TRANSITION',
          `«${STATUS_LABELS[before]}» holatidan «${STATUS_LABELS[status]}»ga o'tib bo'lmaydi`,
          {
            details: { allowed: TRANSITIONS[before] },
          },
        );
      }
      if (status === 'CANCELLED' && !(body.cancelReason && body.cancelReason.trim().length >= 3)) {
        return apiError(400, 'VALIDATION_ERROR', "Ma'lumotlar noto'g'ri to'ldirilgan", {
          fields: [{ field: 'cancelReason', message: 'Bekor qilish sababini yozing' }],
        });
      }
      if (status === 'CONFIRMED') {
        const short = order.items.filter(
          (item) => item.productId !== null && (state.stock.get(item.productId) ?? Infinity) < item.quantity,
        );
        if (short.length) {
          return apiError(
            409,
            'INSUFFICIENT_STOCK',
            `Qoldiq yetarli emas: ${short.map((item) => `${item.productName} (${state.stock.get(item.productId!) ?? 0} dona bor)`).join(', ')}`,
          );
        }
        for (const item of order.items) {
          if (item.productId === null) continue;
          const left = state.stock.get(item.productId);
          if (left !== undefined) state.stock.set(item.productId, left - item.quantity);
          item.stockDeducted = item.quantity;
        }
        order.confirmedAt = new Date().toISOString();
      }
      if (status === 'SHIPPED') order.shippedAt = new Date().toISOString();
      if (status === 'DELIVERED') order.deliveredAt = new Date().toISOString();
      if (status === 'CANCELLED') {
        order.cancelReason = body.cancelReason!.trim();
        order.cancelledAt = new Date().toISOString();
        if (DEDUCTED.includes(before)) {
          for (const item of order.items) {
            if (item.productId === null || !item.stockDeducted) continue;
            state.stock.set(item.productId, (state.stock.get(item.productId) ?? 0) + item.stockDeducted);
            item.stockDeducted = 0;
          }
        }
        changes.push(`Bekor qilish sababi: — → ${order.cancelReason}`);
      }
      order.status = status;
      // Haqiqiy API (audit `summarizeChanges` → `AUDIT_VALUES`) holatni o'zbekcha yozadi: «Holat: Yangi → Tasdiqlandi»
      changes.unshift(`Holat: ${STATUS_LABELS[before]} → ${STATUS_LABELS[status]}`);
    }
    if (body.adminNote !== undefined) {
      // API `clean()`: boshqaruv belgilari (yangi qator ham) olib tashlanadi, bo'sh → null
      // oxlint-disable-next-line no-control-regex -- API `clean()` bilan bir xil
      const note = body.adminNote?.replace(/[\u0000-\u001f\u007f]/g, '').trim() || null;
      if (note && note.length > 2000) {
        return apiError(400, 'VALIDATION_ERROR', "Ma'lumotlar noto'g'ri", {
          fields: [{ field: 'adminNote', message: "Ko'pi bilan 2000 belgi" }],
        });
      }
      if (note !== order.adminNote) changes.push(`Ichki izoh: ${order.adminNote ?? '—'} → ${note ?? '—'}`);
      order.adminNote = note;
    }
    order.version += 1;
    order.updatedAt = new Date().toISOString();
    order.history.push({
      at: order.updatedAt,
      actor: actor(),
      action: status !== before ? "Buyurtma holati o'zgardi" : "Buyurtma ma'lumotlari o'zgardi",
      summary: changes.join('; '),
    });
    return json(200, detailsView(order, state.orders));
  };

  const handle = (url: URL, method: string, body: unknown): Response | null => {
    const path = url.pathname;
    if (path === '/admin/dashboard' && method === 'GET') {
      return json(200, {
        sources: {
          items: [
            ...state.sources.map((source) => ({
              key: source,
              source,
              campaign: null,
              label: source,
              orders: 1,
              revenue: 1,
              share: 1,
              utmSourceFilter: source,
            })),
            {
              key: 'direct',
              source: null,
              campaign: null,
              label: "To'g'ridan-to'g'ri",
              orders: 1,
              revenue: 1,
              share: 1,
              utmSourceFilter: 'direct',
            },
          ],
          total: { orders: 1, revenue: 1 },
        },
      });
    }

    if (path === '/admin/orders' && method === 'GET') {
      const unknown = [...url.searchParams.keys()].filter((key) => !STRICT_LIST.has(key));
      if (unknown.length) return apiError(400, 'VALIDATION_ERROR', `Noma'lum maydon: ${unknown.join(', ')}`);
      const from = url.searchParams.get('from');
      const to = url.searchParams.get('to');
      if (from && to && from > to) return apiError(400, 'VALIDATION_ERROR', '«gacha» sanasi «dan» sanasidan oldin');
      const page = Number(url.searchParams.get('page') ?? 1);
      const pageSize = Number(url.searchParams.get('pageSize') ?? 20);
      if (pageSize > 100) return apiError(400, 'VALIDATION_ERROR', 'pageSize ≤ 100');
      const all = filterOrders(state.orders, url.searchParams, false);
      const rows = filterOrders(state.orders, url.searchParams, true).sort(byNewest);
      const counts = { all: all.length, NEW: 0, CONFIRMED: 0, SHIPPED: 0, DELIVERED: 0, CANCELLED: 0 };
      for (const order of all) counts[order.status] += 1;
      return json(200, {
        items: rows.slice((page - 1) * pageSize, page * pageSize).map(listView),
        page,
        pageSize,
        total: rows.length,
        totalSum: rows.reduce((sum, order) => sum + order.total, 0),
        revenue: rows.filter((order) => order.status !== 'CANCELLED').reduce((sum, order) => sum + order.total, 0),
        statusCounts: counts,
      });
    }

    if (path === '/admin/orders/export' && method === 'GET') {
      const unknown = [...url.searchParams.keys()].filter((key) => !STRICT_EXPORT.has(key));
      if (unknown.length) return apiError(400, 'VALIDATION_ERROR', `Noma'lum maydon: ${unknown.join(', ')}`);
      const rows = filterOrders(state.orders, url.searchParams, true);
      if (rows.length > 20_000) {
        return apiError(400, 'EXPORT_TOO_LARGE', `Juda ko'p qator (${rows.length}). Sana oralig'ini toraytiring`);
      }
      state.exports.push({
        query: new URLSearchParams(url.searchParams),
        rows: rows.length,
        sum: rows.reduce((sum, order) => sum + order.total, 0),
      });
      return new Response(new Blob(['xlsx']), {
        status: 200,
        headers: { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
      });
    }

    const match = /^\/admin\/orders\/(\d+)$/.exec(path);
    if (match) {
      // API `orderIdSchema` — musbat butun son; 0 → 400
      if (Number(match[1]) <= 0) {
        return apiError(400, 'VALIDATION_ERROR', "Ma'lumotlar noto'g'ri", {
          fields: [{ field: 'id', message: 'Musbat son' }],
        });
      }
      const order = state.orders.find((item) => item.id === Number(match[1]));
      if (!order) return apiError(404, 'NOT_FOUND', 'Buyurtma topilmadi');
      if (method === 'GET') return json(200, detailsView(order, state.orders));
      if (method === 'PATCH') return update(order, body as UpdateBody);
    }
    return null;
  };

  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(String(input));
    const method = init.method ?? 'GET';
    const handles = url.pathname === '/admin/dashboard' || url.pathname.startsWith('/admin/orders');
    // Kirish, sessiya, 401 — umumiy soxta API'da
    if (!handles || !api.me || api.me === 'down') return base(input, init);
    const body: unknown = init.body ? JSON.parse(String(init.body)) : undefined;
    state.calls.push(`${method} ${url.pathname}${url.search}${body === undefined ? '' : ` ${JSON.stringify(body)}`}`);
    return handle(url, method, body) ?? base(input, init);
  });
  return state;
}

/** Boshqa menejer o'zgartirgandek: holat (yoki boshqa maydon) va versiya +1 */
export function changeByOther(order: FakeOrder, patch: Partial<FakeOrder>) {
  Object.assign(order, patch, { version: order.version + 1, updatedAt: new Date().toISOString() });
  order.history.push({ at: order.updatedAt, actor: 'Boshqa menejer', action: "Buyurtma holati o'zgardi", summary: '' });
}
