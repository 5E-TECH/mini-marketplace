/**
 * Testlar uchun: dashboard va buyurtmalar ro'yxatining soxta API'si — ikkalasi BITTA buyurtmalar ro'yxatidan
 * BE-14 qoidalari bilan hisoblanadi (soni — hamma buyurtmalar, tushum — bekor qilinmaganlar, kunlar Toshkent
 * bo'yicha). `installFakeApi` (src/test/fake-api.ts) ustidan o'rnatiladi: qolgan so'rovlar unga ketadi.
 */
import { vi } from 'vitest';
import type { DashboardPeriod } from '@/api/dashboard';
import type { OrderStatus } from '@/api/orders';
import type { FakeApiState } from '@/test/fake-api';
import { addDays, tashkentDay } from './format';

export interface FakeOrder {
  id: number;
  createdAt: string;
  status: OrderStatus;
  total: number;
  utmSource: string | null;
  utmCampaign: string | null;
  customerName: string;
}

export interface FakeDashboardState {
  orders: FakeOrder[];
  /** Mahsulot ko'rishlari kunlar bo'yicha (`YYYY-MM-DD` → son) */
  views: Record<string, number>;
  /** `/admin/dashboard` shu status bilan xato qaytaradi (masalan 500) */
  dashboardStatus: number | null;
  /** `/admin/orders?status=NEW` («Javob kutayotgan» va menyudagi son) xato qaytaradi */
  awaitingStatus: number | null;
  /** Javobni o'zgartirish (noto'g'ri qism sinovi) */
  patch: ((body: Record<string, unknown>) => Record<string, unknown>) | null;
}

const DAYS: Record<DashboardPeriod, number> = { today: 1, '7d': 7, '30d': 30 };
const WEEKDAY_SHORT = ['Ya', 'Du', 'Se', 'Ch', 'Pa', 'Ju', 'Sh'];
const STATUS_LABEL: Record<OrderStatus, string> = {
  NEW: 'Yangi',
  CONFIRMED: 'Tasdiqlandi',
  SHIPPED: 'Yuborildi',
  DELIVERED: 'Yetkazildi',
  CANCELLED: 'Bekor qilindi',
};

/** Bugungi (Toshkent) kun */
export const fakeToday = () => tashkentDay(new Date());

/** Toshkent vaqti bilan ISO: `at(addDays(fakeToday(), -1), '10:15')` */
export const at = (day: string, time = '10:00') => new Date(`${day}T${time}:00+05:00`).toISOString();

let nextId = 1000;
export function order(day: string, partial: Partial<FakeOrder> = {}): FakeOrder {
  nextId += 1;
  return {
    id: nextId,
    createdAt: at(day, '09:30'),
    status: 'DELIVERED',
    total: 100_000,
    utmSource: null,
    utmCampaign: null,
    customerName: 'Dilnoza Rahimova',
    ...partial,
  };
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const failure = (status: number) =>
  json(status, { statusCode: status, code: 'INTERNAL_ERROR', message: 'Kutilmagan xato (test)', path: '/' });

const dayOf = (iso: string) => tashkentDay(new Date(iso));
const hourOf = (iso: string) => Number(new Date(new Date(iso).getTime() + 5 * 3600_000).toISOString().slice(11, 13));
const percent = (part: number, whole: number) => (whole ? Math.round((part / whole) * 1000) / 10 : null);
const notCancelled = (item: FakeOrder) => item.status !== 'CANCELLED';
const sum = (items: FakeOrder[]) => items.filter(notCancelled).reduce((total, item) => total + item.total, 0);
const byNewest = (a: FakeOrder, b: FakeOrder) => b.createdAt.localeCompare(a.createdAt) || b.id - a.id;

function summary(state: FakeDashboardState, period: DashboardPeriod) {
  const to = fakeToday();
  const days = DAYS[period];
  const from = addDays(to, -(days - 1));
  const inRange = (start: string, end: string) =>
    state.orders.filter((item) => dayOf(item.createdAt) >= start && dayOf(item.createdAt) <= end);
  const current = inRange(from, to);
  const previous = inRange(addDays(from, -days), addDays(from, -1));
  const views = Object.entries(state.views)
    .filter(([day]) => day >= from && day <= to)
    .reduce((total, [, count]) => total + count, 0);

  const hourly = period === 'today';
  const buckets = hourly
    ? Array.from({ length: 24 }, (_, hour) => String(hour).padStart(2, '0'))
    : Array.from({ length: days }, (_, index) => addDays(from, index));
  const items = buckets.map((bucket) => {
    const rows = current.filter((item) =>
      hourly ? hourOf(item.createdAt) === Number(bucket) : dayOf(item.createdAt) === bucket,
    );
    return {
      key: bucket,
      label: hourly ? `${bucket}:00` : (WEEKDAY_SHORT[new Date(`${bucket}T00:00:00Z`).getUTCDay()] ?? ''),
      ...(hourly ? {} : { date: bucket, isToday: bucket === to }),
      orders: rows.length,
      revenue: sum(rows),
    };
  });

  const groups = new Map<string, FakeOrder[]>();
  for (const item of current) {
    const key = item.utmSource ? `${item.utmSource}|${item.utmCampaign ?? ''}` : 'direct';
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  const sources = [...groups.entries()]
    .map(([key, rows]) => {
      const first = rows[0];
      const source = first?.utmSource ?? null;
      const campaign = source ? (first?.utmCampaign ?? null) : null;
      return {
        key,
        source,
        campaign,
        label: source ? (campaign ? `${source} / ${campaign}` : source) : "To'g'ridan-to'g'ri",
        orders: rows.length,
        revenue: sum(rows),
        share: percent(rows.length, current.length),
        utmSourceFilter: source ?? 'direct',
      };
    })
    .sort((a, b) => b.orders - a.orders || b.revenue - a.revenue || a.label.localeCompare(b.label));

  return {
    period: { key: period, days, from, to, previousFrom: addDays(from, -days), previousTo: addDays(from, -1) },
    today: {
      orders: inRange(to, to).length,
      yesterday: inRange(addDays(to, -1), addDays(to, -1)).length,
    },
    orders: {
      count: current.length,
      cancelled: current.filter((item) => !notCancelled(item)).length,
      previous: previous.length,
    },
    revenue: { amount: sum(current), previous: sum(previous) },
    awaiting: { count: state.orders.filter((item) => item.status === 'NEW').length },
    views: { count: views, previous: 0 },
    conversion: { rate: percent(current.length, views), previous: null },
    chart: { unit: hourly ? 'hour' : 'day', items, peak: null },
    sources: { items: sources, total: { orders: current.length, revenue: sum(current) } },
    topProducts: [
      {
        id: 12,
        name: 'Paxta futbolka, oversize',
        slug: 'paxta-futbolka-oversize',
        status: 'PUBLISHED',
        thumbnailUrl: null,
        views: 640,
        orders: 24,
      },
    ],
    latestOrders: [...state.orders]
      .sort(byNewest)
      .slice(0, 5)
      .map((item) => ({
        id: item.id,
        number: item.id,
        createdAt: item.createdAt,
        customerName: item.customerName,
        total: item.total,
        status: item.status,
        statusLabel: STATUS_LABEL[item.status],
        sourceLabel: 'Buyurtma sahifasi',
        utm: item.utmSource
          ? item.utmCampaign
            ? `${item.utmSource} / ${item.utmCampaign}`
            : item.utmSource
          : "To'g'ridan-to'g'ri",
      })),
    generatedAt: new Date().toISOString(),
  };
}

/** `GET /admin/orders` — ro'yxat filtri (holat, Toshkent kunlari `from`/`to`), yangisidan eskisiga */
export function listOrders(state: FakeDashboardState, params: URLSearchParams) {
  const status = params.get('status');
  const from = params.get('from');
  const to = params.get('to');
  const page = Number(params.get('page') ?? 1);
  const pageSize = Number(params.get('pageSize') ?? 20);
  const filtered = state.orders
    .filter((item) => !status || item.status === status)
    .filter((item) => !from || dayOf(item.createdAt) >= from)
    .filter((item) => !to || dayOf(item.createdAt) <= to)
    .sort(byNewest);
  return {
    items: filtered.slice((page - 1) * pageSize, page * pageSize).map((item) => ({ ...item, number: item.id })),
    page,
    pageSize,
    total: filtered.length,
    totalSum: filtered.reduce((total, item) => total + item.total, 0),
    revenue: sum(filtered),
  };
}

export function installFakeDashboard(api: FakeApiState, initial: Partial<FakeDashboardState> = {}): FakeDashboardState {
  const state: FakeDashboardState = {
    orders: [],
    views: {},
    dashboardStatus: null,
    awaitingStatus: null,
    patch: null,
    ...initial,
  };
  const base = globalThis.fetch;
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(String(input));
    const method = init.method ?? 'GET';
    if (method === 'GET' && url.pathname === '/admin/dashboard' && api.me && api.me !== 'down') {
      api.calls.push(`${method} ${url.pathname}${url.search}`);
      if (state.dashboardStatus) return failure(state.dashboardStatus);
      const period = (url.searchParams.get('period') ?? '7d') as DashboardPeriod;
      const body = summary(state, period) as unknown as Record<string, unknown>;
      return json(200, state.patch ? state.patch(body) : body);
    }
    if (method === 'GET' && url.pathname === '/admin/orders' && api.me && api.me !== 'down') {
      api.calls.push(`${method} ${url.pathname}${url.search}`);
      if (state.awaitingStatus && url.searchParams.get('status') === 'NEW') return failure(state.awaitingStatus);
      return json(200, listOrders(state, url.searchParams));
    }
    return base(input, init);
  });
  return state;
}
