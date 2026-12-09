import type { DashboardPeriod } from '@/api/dashboard';
import type { OrderStatus } from '@/api/orders';

/**
 * Buyurtmalar ro'yxatiga havola (ADM-09 shu manzil parametrlarini o'qiydi). Nomlar va qiymatlar
 * `GET /admin/orders` filtri bilan bir xil — ro'yxat ularni API'ga o'zgartirmasdan uzatadi:
 * - `status` — `NEW | CONFIRMED | SHIPPED | DELIVERED | CANCELLED` (`/orders?status=NEW` — «Yangi» tabi);
 * - `from`, `to` — Toshkent kuni `YYYY-MM-DD`, ikkalasi ham ichida (`from=to` — bitta kun).
 * Dashboard'dagi son shu filtr bilan ochilgan ro'yxatdagi jami bilan teng (BE-14 bir xil qoidada sanaydi).
 */
export function ordersUrl(filter: { status?: OrderStatus; from?: string; to?: string } = {}): string {
  const params = new URLSearchParams();
  if (filter.status) params.set('status', filter.status);
  if (filter.from) params.set('from', filter.from);
  if (filter.to) params.set('to', filter.to);
  const query = params.toString();
  return query ? `/orders?${query}` : '/orders';
}

export const AWAITING_URL = ordersUrl({ status: 'NEW' });
export const orderUrl = (id: number) => `/orders/${id}`;
export const productUrl = (id: number) => `/products/${id}`;
/** Yangi mahsulot formasi (ADM-05) */
export const NEW_PRODUCT_URL = '/products/new';

/**
 * Reklama havolalari va natijalari (ADM-12) — dashboard davri bilan: jadvaldagi raqamlar shu davr uchun.
 * Sukut bo'yicha davr (7 kun) manzilga yozilmaydi.
 */
export function adLinksUrl(period?: DashboardPeriod): string {
  return period && period !== '7d' ? `/ad-links?period=${period}` : '/ad-links';
}

/** «7 kunlik tushum» */
export const PERIOD_ADJECTIVE: Record<DashboardPeriod, string> = {
  today: 'Bugungi',
  '7d': '7 kunlik',
  '30d': '30 kunlik',
};

/** «Tushum · 7 kun» */
export const PERIOD_SHORT: Record<DashboardPeriod, string> = {
  today: 'bugun',
  '7d': '7 kun',
  '30d': '30 kun',
};

/** «Buyurtmalar · soʻnggi 7 kun» */
export const PERIOD_TITLE: Record<DashboardPeriod, string> = {
  today: 'bugun, soatlar boʻyicha',
  '7d': 'soʻnggi 7 kun',
  '30d': 'soʻnggi 30 kun',
};
