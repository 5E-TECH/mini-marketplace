import { api } from './client';

export type OrderStatus = 'NEW' | 'CONFIRMED' | 'SHIPPED' | 'DELIVERED' | 'CANCELLED';

export interface OrderListMeta {
  page: number;
  pageSize: number;
  total: number;
  statusCounts: Record<OrderStatus | 'all', number>;
}

/** «Yangi» holatdagi buyurtmalar soni (menyudagi nishon). Dashboard'dagi «Javob kutayotgan» bilan bir xil. */
export async function fetchNewOrdersCount(signal?: AbortSignal): Promise<number> {
  const list = await api.get<OrderListMeta>('/admin/orders', { query: { status: 'NEW', pageSize: 1 }, signal });
  return list.total;
}

// --- ADM-09: buyurtmalar ro'yxati va tafsilot (apps/api/src/orders, BE-09) ---------------------------------

export const ORDER_STATUSES: readonly OrderStatus[] = ['NEW', 'CONFIRMED', 'SHIPPED', 'DELIVERED', 'CANCELLED'];

/** CART — savat, ONE_CLICK — «Bir klikda», ORDER_PAGE — reklama uchun buyurtma sahifasi */
export type OrderSource = 'CART' | 'ONE_CLICK' | 'ORDER_PAGE';
export const ORDER_SOURCES: readonly OrderSource[] = ['CART', 'ONE_CLICK', 'ORDER_PAGE'];

export type DeliveryMethod = 'PICKUP' | 'COURIER';

/** `utmSource` filtrida UTMsiz (to'g'ridan-to'g'ri) buyurtmalar */
export const DIRECT_UTM = 'direct';

/** Ro'yxat qatori (`GET /admin/orders` → items) */
export interface OrderListItem {
  id: number;
  number: number;
  createdAt: string;
  status: OrderStatus;
  statusLabel: string;
  customerName: string;
  /** `+998901234567` */
  customerPhone: string;
  total: number;
  source: OrderSource;
  sourceLabel: string;
  /** «instagram / kuzgi_aksiya» yoki «To'g'ridan-to'g'ri» */
  utm: string;
  itemsCount: number;
  version: number;
}

export interface OrderList extends OrderListMeta {
  items: OrderListItem[];
  /** Filtrga mos buyurtmalar summasi (bekor qilinganlar ham) — Excel'dagi «Jami» bilan bir xil */
  totalSum: number;
  /** Tushum: bekor qilinganlarsiz (dashboard bilan bir xil) */
  revenue: number;
}

/** Ro'yxat va Excel uchun umumiy filtr (API nomlari bilan) */
export interface OrderFilter {
  status?: OrderStatus;
  source?: OrderSource;
  /** utm_source; `direct` — UTMsiz */
  utmSource?: string;
  /** Toshkent kuni `YYYY-MM-DD`, ikkalasi ham ichida */
  from?: string;
  to?: string;
  /** Ism, telefon (oxirgi raqamlari ham) yoki buyurtma raqami */
  q?: string;
}

export interface OrderItem {
  id: number;
  /** O'chirilgan mahsulot — `null` (nomi, artikuli va narxi buyurtmada saqlangan) */
  productId: number | null;
  productSlug: string | null;
  sku: string;
  productName: string;
  /** Chegirmasiz narx (buyurtma paytida) */
  basePrice: number;
  /** Sotilgan narx */
  unitPrice: number;
  quantity: number;
  lineTotal: number;
  /** Tasdiqlanganda qoldiqdan ayrilgan miqdor (bekor qilinsa aynan shuncha qaytadi) */
  stockDeducted: number;
}

export interface OrderHistoryEntry {
  at: string;
  actor: string;
  action: string;
  summary: string;
}

export interface SamePhoneOrder {
  number: number;
  createdAt: string;
  status: OrderStatus;
  statusLabel: string;
  total: number;
  sourceLabel: string;
  /** 10 daqiqa ichida — ehtimol takroriy */
  possibleDuplicate: boolean;
}

/** Tafsilot (`GET /admin/orders/:id`, `PATCH` javobi ham shu) */
export interface OrderDetails {
  id: number;
  number: number;
  status: OrderStatus;
  statusLabel: string;
  source: OrderSource;
  sourceLabel: string;
  locale: 'uz' | 'ru';
  customerName: string;
  customerPhone: string;
  /** `null` — usul menejer bilan kelishiladi */
  deliveryMethod: DeliveryMethod | null;
  address: string | null;
  comment: string | null;
  adminNote: string | null;
  cancelReason: string | null;
  version: number;
  itemsTotal: number;
  discount: number;
  subtotal: number;
  /** `null` — yetkazish narxi kelishiladi */
  deliveryFee: number | null;
  total: number;
  utm: string;
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  utmContent: string | null;
  utmTerm: string | null;
  fbclid: string | null;
  landingPath: string | null;
  referrer: string | null;
  createdAt: string;
  updatedAt: string;
  confirmedAt: string | null;
  shippedAt: string | null;
  deliveredAt: string | null;
  cancelledAt: string | null;
  items: OrderItem[];
  allowedTransitions: { status: OrderStatus; label: string }[];
  samePhoneOrders: SamePhoneOrder[];
  history: OrderHistoryEntry[];
}

/** `PATCH /admin/orders/:id` — `version` majburiy (ikki menejer bir vaqtda o'zgartirsa 409 `VERSION_CONFLICT`) */
export interface OrderUpdate {
  version: number;
  status?: OrderStatus;
  /** Bekor qilishda majburiy (3–500 belgi) */
  cancelReason?: string;
  /** Ichki izoh (≤ 2000), `null` — o'chirish */
  adminNote?: string | null;
}

/** API xato kodlari (apps/api/src/orders/orders.service.ts → OrderErrorCode) */
export const OrderErrorCode = {
  InvalidTransition: 'INVALID_TRANSITION',
  InsufficientStock: 'INSUFFICIENT_STOCK',
  VersionConflict: 'VERSION_CONFLICT',
  ExportTooLarge: 'EXPORT_TOO_LARGE',
} as const;

/** Ichki izoh va bekor qilish sababi chegaralari (API bilan bir xil) */
export const ADMIN_NOTE_MAX = 2_000;
export const CANCEL_REASON_MIN = 3;
export const CANCEL_REASON_MAX = 500;

const filterQuery = (filter: OrderFilter) => ({
  status: filter.status,
  source: filter.source,
  utmSource: filter.utmSource,
  from: filter.from,
  to: filter.to,
  q: filter.q,
});

export function fetchOrders(
  filter: OrderFilter & { page: number; pageSize: number },
  signal?: AbortSignal,
): Promise<OrderList> {
  return api.get<OrderList>('/admin/orders', {
    query: { ...filterQuery(filter), page: filter.page, pageSize: filter.pageSize },
    signal,
  });
}

export function fetchOrder(id: number, signal?: AbortSignal): Promise<OrderDetails> {
  return api.get<OrderDetails>(`/admin/orders/${id}`, { signal });
}

export function updateOrder(id: number, body: OrderUpdate): Promise<OrderDetails> {
  return api.patch<OrderDetails>(`/admin/orders/${id}`, body);
}

/** Excel (`buyurtmalar-YYYY-MM-DD.xlsx`) — ro'yxatdagi filtr bilan, sahifasiz; 20 000 qatordan ko'p bo'lsa 400 */
export function exportOrders(filter: OrderFilter): Promise<Blob> {
  return api.get<Blob>('/admin/orders/export', {
    query: filterQuery(filter),
    responseType: 'blob',
    timeoutMs: 120_000,
  });
}
