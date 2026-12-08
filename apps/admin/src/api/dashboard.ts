import { api } from './client';
import type { OrderStatus } from './orders';

/** Dashboard davri (apps/api/src/analytics/period.ts): bugun, so'nggi 7 va 30 kun — bugun ham ichida, Toshkent kunlari */
export type DashboardPeriod = 'today' | '7d' | '30d';

export interface DashboardChartItem {
  /** Kun `YYYY-MM-DD` yoki soat `HH` (davr «bugun» bo'lsa) */
  key: string;
  /** Haftaning qisqa nomi («Du») yoki soat («14:00») */
  label: string;
  /** Faqat kunlik grafikda */
  date?: string;
  isToday?: boolean;
  /** Buyurtma yo'q kun/soat ham keladi — 0 */
  orders: number;
  /** Bekor qilinganlarsiz */
  revenue: number;
}

export interface DashboardSource {
  key: string;
  /** utm_source; `null` — UTMsiz («to'g'ridan-to'g'ri») */
  source: string | null;
  campaign: string | null;
  label: string;
  orders: number;
  revenue: number;
  /** Buyurtmalardagi ulushi, % (bir xona) */
  share: number | null;
  /** Buyurtmalar ro'yxati filtri: `utmSource=…` (`direct` — UTMsiz) */
  utmSourceFilter: string;
}

export interface DashboardTopProduct {
  id: number;
  name: string;
  slug: string;
  status: 'DRAFT' | 'PUBLISHED' | 'HIDDEN';
  thumbnailUrl: string | null;
  views: number;
  orders: number;
}

export interface DashboardOrder {
  id: number;
  number: number;
  createdAt: string;
  customerName: string;
  total: number;
  status: OrderStatus;
  statusLabel: string;
  sourceLabel: string;
  /** «instagram / kuzgi_aksiya» yoki «To'g'ridan-to'g'ri» */
  utm: string;
}

/**
 * `GET /admin/dashboard?period=…` (BE-14). Hamma raqamlar buyurtmalar ro'yxati qoidalari bilan:
 * buyurtmalar soni — bekor qilinganlar ham (`from/to` filtri bilan teng), tushum — bekor qilinmaganlar.
 */
export interface DashboardSummary {
  period: {
    key: DashboardPeriod;
    days: number;
    /** Birinchi va oxirgi kun (ikkalasi ham ichida); `to` — bugun (Toshkent) */
    from: string;
    to: string;
    previousFrom: string;
    previousTo: string;
    timeZone: string;
  };
  /** Bugun va kecha — davrdan qat'i nazar */
  today: { orders: number; yesterday: number };
  orders: { count: number; cancelled: number; previous: number };
  revenue: { amount: number; previous: number };
  awaiting: { count: number };
  views: { count: number; previous: number };
  /** Ko'rish yo'q — `null` («—») */
  conversion: { rate: number | null; previous: number | null };
  chart: {
    unit: 'hour' | 'day';
    items: DashboardChartItem[];
    peak: { key: string; label: string; orders: number } | null;
  };
  sources: { items: DashboardSource[]; total: { orders: number; revenue: number } };
  topProducts: DashboardTopProduct[];
  /** So'nggi 5 buyurtma (davrdan qat'i nazar) */
  latestOrders: DashboardOrder[];
  generatedAt: string;
}

export function fetchDashboard(period: DashboardPeriod, signal?: AbortSignal): Promise<DashboardSummary> {
  return api.get<DashboardSummary>('/admin/dashboard', { query: { period }, signal });
}

interface OrderListPage {
  items: { id: number; createdAt: string }[];
  total: number;
}

export interface AwaitingOrders {
  /** «Yangi» holatdagi hamma buyurtmalar — ro'yxatning `status=NEW` filtri bilan teng */
  count: number;
  /** Eng eskisi qachon kelgan (telefondagi «Eng eskisi — bugun 10:15 dan beri»); bilinmasa `null` */
  oldestAt: string | null;
  /** Qachon tekshirildi («bugun»/«kecha» shu vaqtga nisbatan) */
  checkedAt: string;
}

/**
 * «Javob kutayotgan» bloki — dashboard so'rovidan alohida (u ishlamasa ham shu blok ishlaydi).
 * Ro'yxat yangisidan eskisiga saralangan, shuning uchun `pageSize=1` da oxirgi sahifa — eng eskisi.
 */
export async function fetchAwaitingOrders(withOldest: boolean, signal?: AbortSignal): Promise<AwaitingOrders> {
  const first = await api.get<OrderListPage>('/admin/orders', { query: { status: 'NEW', pageSize: 1 }, signal });
  const checkedAt = new Date().toISOString();
  if (!withOldest || first.total < 1) return { count: first.total, oldestAt: null, checkedAt };
  if (first.total === 1) return { count: 1, oldestAt: first.items[0]?.createdAt ?? null, checkedAt };
  try {
    const last = await api.get<OrderListPage>('/admin/orders', {
      query: { status: 'NEW', pageSize: 1, page: first.total },
      signal,
    });
    return { count: first.total, oldestAt: last.items[0]?.createdAt ?? null, checkedAt };
  } catch (error) {
    if (signal?.aborted) throw error;
    // Eng eskisining vaqti — qo'shimcha ma'lumot; olinmasa son baribir ko'rinadi
    return { count: first.total, oldestAt: null, checkedAt };
  }
}
