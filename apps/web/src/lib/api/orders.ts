import type { Locale } from '@/i18n/config';
import { API_UNAVAILABLE, ApiError, apiFetch } from './client';

/**
 * Buyurtma API klienti (BE-09): savat narxi, buyurtma berish va rahmat sahifasi. Savat (FE-10), reklama buyurtma
 * sahifasi (FE-08) va «Bir klikda» (FE-09) — bitta endpoint, bitta klient. Shartnoma:
 * apps/api/src/orders/orders.controller.ts, order.schemas.ts, orders.service.ts.
 */

export type DeliveryMethod = 'PICKUP' | 'COURIER';
/** Kuryer narxi hududga qarab (sozlamalar → `delivery`) */
export type DeliveryZone = 'TASHKENT_CITY' | 'TASHKENT_REGION' | 'OTHER';
export type OrderSource = 'CART' | 'ONE_CLICK' | 'ORDER_PAGE';

export interface OrderItemInput {
  productId: number;
  /** 1–99 */
  quantity: number;
  /** Mijoz ko'rgan narx: hisobga olinmaydi, farq bo'lsa — `priceChanges` (yoki `onPriceChange: 'ask'` da 409) */
  price?: number;
}

export interface QuoteLine {
  productId: number;
  slug: string;
  sku: string;
  /** So'ralgan tilda */
  name: string;
  quantity: number;
  /** Chegirmasiz narx */
  basePrice: number;
  /** Hozirgi narx (chegirma bilan) */
  unitPrice: number;
  lineTotal: number;
  discount: number;
  promotionId: number | null;
  /** Savatda tanlash mumkin bo'lgan eng ko'p miqdor */
  maxQuantity: number;
}

export interface CartProblem {
  productId: number;
  /** UNAVAILABLE — sotuvda yo'q (yashirilgan, o'chirilgan); INSUFFICIENT_STOCK — qoldiq yetmaydi */
  code: 'UNAVAILABLE' | 'INSUFFICIENT_STOCK';
  /** Faqat o'zbekcha — saytda o'z matni ishlatiladi */
  message: string;
  /** INSUFFICIENT_STOCK: qancha bor (0 — tugagan) */
  available?: number;
}

export interface PriceChange {
  productId: number;
  name: string;
  was: number;
  now: number;
}

/** POST /cart/quote — buyurtma bermasdan joriy narxlar */
export interface CartQuote {
  /** Faqat buyurtma qilsa bo'ladiganlari (muammolilari `problems` da) */
  items: QuoteLine[];
  problems: CartProblem[];
  priceChanges: PriceChange[];
  /** Chegirmasiz jami */
  itemsTotal: number;
  discount: number;
  /** Mahsulotlar (chegirma bilan) */
  subtotal: number;
  /** null — «menejer bilan kelishiladi» (usul tanlanmagan yoki hudud narxi yo'q) */
  deliveryFee: number | null;
  deliveryNote: string | null;
  total: number;
}

export interface QuoteRequest {
  lang: Locale;
  items: OrderItemInput[];
  deliveryMethod?: DeliveryMethod | null;
  deliveryZone?: DeliveryZone;
}

export interface OrderUtm {
  source?: string;
  medium?: string;
  campaign?: string;
  content?: string;
  term?: string;
}

/** POST /orders tanasi (API sxemasi qat'iy — ortiqcha kalit 400) */
export interface CreateOrderBody {
  source: OrderSource;
  lang: Locale;
  customerName: string;
  /** «+998901234567» yoki «901234567» */
  phone: string;
  deliveryMethod?: DeliveryMethod | null;
  deliveryZone?: DeliveryZone;
  /** Kuryerda majburiy */
  address?: string | null;
  /** ≤ 1000 belgi */
  comment?: string | null;
  items: OrderItemInput[];
  utm?: OrderUtm;
  fbclid?: string;
  landingPath?: string;
  referrer?: string;
  /** Meta Purchase (server) uchun: `_fbp`, `_fbc` va buyurtma berilgan sahifa */
  meta?: { fbp?: string; fbc?: string; pageUrl?: string };
  /** Shu raqamdan 1 daqiqa ichida buyurtma bo'lsa ham yaratish (mijoz tasdiqladi) */
  confirmDuplicate?: boolean;
  /** `ask` — narx o'zgargan bo'lsa avval 409 PRICE_CHANGED (yangi narxni ko'rsatish uchun) */
  onPriceChange?: 'accept' | 'ask';
}

/** Meta Purchase uchun (Pixel — shu `eventId` bilan; server nusxasini API o'zi yuborgan) */
export interface PurchaseTracking {
  eventId: string;
  value: number;
  currency: string;
  contentIds: string[];
  numItems: number;
}

export interface OrderReceipt {
  /** Buyurtma raqami (masalan, 1048) */
  number: number;
  /** Rahmat sahifasi havolasi uchun (raqam bilan begona buyurtmani ochib bo'lmaydi) */
  publicToken: string;
  status: string;
  createdAt: string;
  items: {
    productId: number | null;
    sku: string;
    name: string;
    quantity: number;
    basePrice: number;
    unitPrice: number;
    lineTotal: number;
  }[];
  itemsTotal: number;
  discount: number;
  subtotal: number;
  deliveryFee: number | null;
  total: number;
  priceChanges: PriceChange[];
  message?: string;
  tracking: PurchaseTracking;
}

/** GET /orders/thank-you/:token — ism, telefon va manzil qaytmaydi */
export interface ThankYou {
  number: number;
  status: string;
  source: OrderSource;
  createdAt: string;
  items: { productId: number | null; name: string; quantity: number; unitPrice: number; lineTotal: number }[];
  subtotal: number;
  deliveryFee: number | null;
  total: number;
  /** `alreadySent: false` — birinchi ochilish: Pixel Purchase shunda yuboriladi */
  purchase: PurchaseTracking & { alreadySent: boolean };
}

/** Idempotency-Key talabi (API `IDEMPOTENCY_KEY`) */
export const IDEMPOTENCY_KEY = /^[A-Za-z0-9_-]{8,100}$/;
/** Rahmat sahifasi tokeni — UUID (boshqa qiymat API ga yuborilmaydi) */
const THANK_YOU_TOKEN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isThankYouToken(token: string): boolean {
  return THANK_YOU_TOKEN.test(token);
}

/** Savat narxi: joriy narxlar, chegirma, yetkazish, mavjudlik muammolari va «narx o'zgardi» */
export function quoteCart(request: QuoteRequest, signal?: AbortSignal): Promise<CartQuote> {
  return apiFetch<CartQuote>('/cart/quote', { method: 'POST', body: request, signal, cache: 'no-store' });
}

/**
 * Buyurtma berish. `idempotencyKey` — bitta urinish uchun bir marta yaratiladi va qayta yuborishda (3 marta tez
 * bosish, internet uzilib qayta urinish) o'zgarmaydi: server o'sha buyurtmani qaytaradi (200), ikkinchisi yaratilmaydi.
 * Xatolar — `ApiError`; turini `orderFailure()` aniqlaydi.
 */
export function createOrder(
  body: CreateOrderBody,
  idempotencyKey: string,
  signal?: AbortSignal,
): Promise<OrderReceipt> {
  if (!IDEMPOTENCY_KEY.test(idempotencyKey)) throw new Error('Idempotency-Key: 8–100 belgi (A–Z, 0–9, - yoki _)');
  return apiFetch<OrderReceipt>('/orders', {
    method: 'POST',
    body,
    signal,
    cache: 'no-store',
    headers: { 'Idempotency-Key': idempotencyKey },
    // Buyurtma tranzaksiyasi + navbat: sekin internetda 8 soniya kamlik qiladi (takror yuborish baribir xavfsiz)
    timeoutMs: 20_000,
  });
}

/** Rahmat sahifasi (serverda chaqiriladi). Noto'g'ri token — 404 kabi `ApiError` */
export function getThankYou(token: string): Promise<ThankYou> {
  if (!isThankYouToken(token)) {
    return Promise.reject(new ApiError({ statusCode: 404, code: 'NOT_FOUND', message: 'Buyurtma topilmadi' }));
  }
  return apiFetch<ThankYou>(`/orders/thank-you/${encodeURIComponent(token)}`, { cache: 'no-store' });
}

/** Buyurtma xatosining turi — sahifa har biriga o'z xabarini ko'rsatadi */
export type OrderFailure =
  /** 400: maydonlar xatosi (`customerName`, `phone`, `address`, `comment`, `items`, …) */
  | { kind: 'fields'; fields: Record<string, string> }
  /** 409 CART_PROBLEMS: mahsulot sotuvdan olingan yoki qoldiq yetmaydi (savat tozalanmaydi) */
  | { kind: 'cartProblems'; problems: CartProblem[] }
  /** 409 DUPLICATE_ORDER: shu raqamdan 1 daqiqa ichida buyurtma bor — so'rab, `confirmDuplicate: true` bilan */
  | { kind: 'duplicate'; secondsAgo: number | null }
  /** 409 PRICE_CHANGED (`onPriceChange: 'ask'`): yangi narxlar */
  | { kind: 'priceChanged'; priceChanges: PriceChange[]; total: number | null }
  /** 429: bitta IP dan daqiqada 5 tadan ko'p */
  | { kind: 'rateLimited'; retryAfterSeconds: number | null }
  /** Internet yo'q, vaqt tugadi yoki server ishlamayapti — ma'lumot saqlanadi, qayta yuborish xavfsiz */
  | { kind: 'unavailable' }
  | { kind: 'unknown'; message: string };

function numberOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function arrayOf<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

export function orderFailure(error: unknown): OrderFailure {
  if (!(error instanceof ApiError)) {
    // `apiFetch` tarmoq xatosini ApiError ga o'raydi; bu yerga faqat kutilmagan xato tushadi
    return { kind: 'unknown', message: error instanceof Error ? error.message : String(error) };
  }
  const details = error.details ?? {};
  if (error.code === API_UNAVAILABLE || error.status >= 500 || error.status === 408) return { kind: 'unavailable' };
  if (error.status === 429) return { kind: 'rateLimited', retryAfterSeconds: numberOrNull(details.retryAfterSeconds) };
  if (error.code === 'CART_PROBLEMS') return { kind: 'cartProblems', problems: arrayOf<CartProblem>(details.problems) };
  if (error.code === 'DUPLICATE_ORDER') return { kind: 'duplicate', secondsAgo: numberOrNull(details.secondsAgo) };
  if (error.code === 'PRICE_CHANGED') {
    return {
      kind: 'priceChanged',
      priceChanges: arrayOf<PriceChange>(details.priceChanges),
      total: numberOrNull(details.total),
    };
  }
  if (error.status === 400 && error.fields?.length) {
    const fields: Record<string, string> = {};
    for (const { field, message } of error.fields) {
      // `items.0.quantity` → `items`; birinchi xabar qoladi
      const key = field.split('.')[0] ?? field;
      fields[key] ??= message;
    }
    return { kind: 'fields', fields };
  }
  return { kind: 'unknown', message: error.message };
}

/*
 * FE-08 (buyurtma sahifasi) qo'shimchasi.
 */

/**
 * Rahmat sahifasi — serverda, mijoz IP'si bilan (`X-Forwarded-For`). API rahmat sahifasini daqiqasiga 60 ta so'rov bilan
 * IP bo'yicha cheklaydi: sahifa serverda tayyorlanadi, IP uzatilmasa hamma mijoz sayt serverining bitta IP'si bo'lib
 * sanaladi va reklama tushganda rahmat sahifasi 429 bilan yiqiladi. Noto'g'ri token — 404 kabi `ApiError`.
 */
export function getThankYouFor(token: string, headers: HeadersInit | undefined): Promise<ThankYou> {
  if (!isThankYouToken(token)) return getThankYou(token);
  return apiFetch<ThankYou>(`/orders/thank-you/${encodeURIComponent(token)}`, { cache: 'no-store', headers });
}
