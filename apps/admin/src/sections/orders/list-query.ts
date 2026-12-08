import { ORDER_SOURCES, ORDER_STATUSES, type OrderFilter, type OrderSource, type OrderStatus } from '@/api/orders';

/**
 * Ro'yxat holati URL'da (dashboard va menyu havolalari ham shu nomlar bilan, `sections/dashboard/links.ts`):
 * `/orders?status=NEW&from=2026-12-01&to=2026-12-08&source=ORDER_PAGE&utmSource=instagram&q=4567&page=2&size=50`.
 * Nomlar va qiymatlar `GET /admin/orders` filtri bilan bir xil. Noto'g'ri qiymat e'tiborsiz qoladi (API 400 bermasin).
 * Tafsilot `/orders/:id?…` — ro'yxat filtri shu manzilda saqlanadi (yopilganda ro'yxat o'sha holatda).
 */
export interface ListState {
  status: OrderStatus | undefined;
  from: string | undefined;
  to: string | undefined;
  source: OrderSource | undefined;
  utmSource: string | undefined;
  q: string;
  page: number;
  pageSize: number;
}

export const PAGE_SIZES = [20, 50, 100] as const;
export const DEFAULT_PAGE_SIZE = 20;
/** API: qidiruv va utm_source chegaralari */
export const MAX_QUERY_LENGTH = 100;
export const MAX_UTM_LENGTH = 255;
/** URL'dagi sahifa chegarasi (qo'lda yozilgan `?page=999999999` so'rovni osib qo'ymasin) */
export const MAX_PAGE = 10_000;

export const ORDERS_PATH = '/orders';

const positiveInt = (value: string | null): number | undefined => {
  if (!value || !/^\d{1,9}$/.test(value)) return undefined;
  const number = Number(value);
  return number > 0 ? number : undefined;
};

/** Haqiqiy kun `YYYY-MM-DD` (2026-02-30 — yo'q) */
export function isDay(value: string | null | undefined): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function parseListState(params: URLSearchParams): ListState {
  const status = params.get('status')?.toUpperCase();
  const source = params.get('source')?.toUpperCase();
  const size = positiveInt(params.get('size'));
  let from = params.get('from');
  let to = params.get('to');
  if (!isDay(from)) from = null;
  if (!isDay(to)) to = null;
  // «dan» «gacha» dan keyin bo'lsa — almashtiriladi (API 400 qaytaradi)
  if (from && to && from > to) [from, to] = [to, from];
  const utmSource = params.get('utmSource')?.trim().slice(0, MAX_UTM_LENGTH);
  return {
    status: ORDER_STATUSES.find((item) => item === status),
    from: from ?? undefined,
    to: to ?? undefined,
    source: ORDER_SOURCES.find((item) => item === source),
    utmSource: utmSource || undefined,
    q: (params.get('q') ?? '').slice(0, MAX_QUERY_LENGTH),
    page: Math.min(positiveInt(params.get('page')) ?? 1, MAX_PAGE),
    pageSize: PAGE_SIZES.find((item) => item === size) ?? DEFAULT_PAGE_SIZE,
  };
}

/** Holat → URL (standart qiymatlar yozilmaydi) */
export function toSearchParams(state: ListState): URLSearchParams {
  const params = new URLSearchParams();
  if (state.status) params.set('status', state.status);
  if (state.from) params.set('from', state.from);
  if (state.to) params.set('to', state.to);
  if (state.source) params.set('source', state.source);
  if (state.utmSource) params.set('utmSource', state.utmSource);
  const q = state.q.trim();
  if (q) params.set('q', q);
  if (state.page > 1) params.set('page', String(state.page));
  if (state.pageSize !== DEFAULT_PAGE_SIZE) params.set('size', String(state.pageSize));
  return params;
}

/** API filtri — ro'yxat ham, Excel ham shu bilan (TC7: fayldagi son va summa ro'yxatdagidek) */
export function toApiFilter(state: ListState): OrderFilter {
  // «#1048» (jadvaldan yoki Telegram xabaridan nusxa) — API raqam sifatida faqat raqamlarni taniydi
  const q = state.q.trim().replace(/^#\s*(?=\d)/, '');
  return {
    status: state.status,
    source: state.source,
    utmSource: state.utmSource,
    from: state.from,
    to: state.to,
    q: q || undefined,
  };
}

/** Holat tabidan tashqari filtrlar (bo'sh holat matni va «Tozalash» uchun) */
export const hasFilters = (state: ListState) =>
  Boolean(state.q.trim() || state.from || state.to || state.source || state.utmSource);

/** Telefondagi «Filtr» tugmasidagi son (qidiruv va holatdan tashqari) */
export const extraFilterCount = (state: ListState) =>
  [state.from || state.to, state.source, state.utmSource].filter(Boolean).length;

/** Filtr kaliti (sahifasiz): shu o'zgarsa — birinchi sahifa, eski ro'yxat xira */
export const filterKey = (state: ListState) => JSON.stringify(toApiFilter(state));

/** `/orders/1048?status=NEW` — ro'yxat filtri saqlanadi */
export const orderPath = (id: number, search = '') => `${ORDERS_PATH}/${id}${search}`;
export const listPath = (search = '') => `${ORDERS_PATH}${search}`;
