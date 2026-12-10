import type { Locale } from '@/i18n/config';
import type { Attribution } from '@/lib/analytics/attribution';
import type { CreateOrderBody } from '@/lib/api/orders';
import { newEventId } from '@/lib/meta/track';
import type { OrderAttempt } from '@/lib/order-page/draft';
import { NAME_MAX, orderSignature } from '@/lib/order-page/form';
import { toE164 } from '@/lib/phone';
import { MAX_ORDER_QUANTITY } from '@/lib/product';

/**
 * «Bir klikda buyurtma» (FE-09): savatsiz, mahsulot sahifasidan — ism, telefon va miqdor. Buyurtma klienti bitta
 * (`lib/api/orders`), tekshiruv, maydon xatolari va takroriy yuborish kaliti — buyurtma sahifasinikidek
 * (`lib/order-page/form`: `validateOrderForm`, `mapServerFieldErrors`, `orderSignature`).
 */

/** Ommaviy oferta — API dagi doimiy sahifa (`pages.service` SYSTEM_PAGES.offer), savat bilan bir xil */
export const OFFER_PATH = '/page/ommaviy-oferta';

export type QuickOrderField = 'name' | 'phone';

/** Oynadagi maydon id si (sahifada bitta «Bir klikda» oynasi) */
export const quickOrderFieldId = (field: QuickOrderField) => `quick-order-${field}`;

export interface QuickOrderValues {
  name: string;
  /** Faqat raqamlar, +998 siz: «901234567» */
  phone: string;
}

/** Tanlash mumkin bo'lgan eng ko'p miqdor: qoldiq (`maxQuantity`, «buyurtma asosida» — 99), API cheklovi 99 */
export function quickOrderLimit(maxQuantity: number): number {
  return Math.max(0, Math.min(Math.trunc(maxQuantity) || 0, MAX_ORDER_QUANTITY));
}

interface BuildBodyInput {
  values: QuickOrderValues;
  productId: number;
  quantity: number;
  /** Mijoz ko'rgan (tasdiqlagan) narx: server narxi boshqacha bo'lsa — 409 PRICE_CHANGED (`onPriceChange: 'ask'`) */
  price: number;
  locale: Locale;
  attribution?: Attribution;
  meta?: CreateOrderBody['meta'];
  confirmDuplicate?: boolean;
}

/** `POST /orders` body: manba — `ONE_CLICK` (admin va Telegram xabarida «Bir klikda»), reklama manbasi bilan */
export function buildQuickOrderBody({
  values,
  productId,
  quantity,
  price,
  locale,
  attribution,
  meta,
  confirmDuplicate,
}: BuildBodyInput): CreateOrderBody {
  return {
    source: 'ONE_CLICK',
    lang: locale,
    customerName: values.name.trim().slice(0, NAME_MAX),
    phone: toE164(values.phone) ?? '',
    items: [{ productId, quantity, price }],
    ...(attribution?.utm ? { utm: attribution.utm } : {}),
    ...(attribution?.fbclid ? { fbclid: attribution.fbclid } : {}),
    ...(attribution?.landingPath ? { landingPath: attribution.landingPath } : {}),
    ...(attribution?.referrer ? { referrer: attribution.referrer } : {}),
    ...(meta && Object.values(meta).some(Boolean) ? { meta } : {}),
    ...(confirmDuplicate ? { confirmDuplicate: true } : {}),
    onPriceChange: 'ask',
  };
}

/*
 * Buyurtma urinishi — tab ichida (`sessionStorage`), mahsulot bo'yicha:
 * - `id` — Meta `InitiateCheckout` shu urinish uchun bir marta (oyna qayta ochilsa ham);
 * - `idempotency` — oxirgi yuborilgan mazmun imzosi (`orderSignature`: ism, telefon, mahsulot, miqdor) va uning
 *   `Idempotency-Key` i. Mazmun o'zgarmasa kalit ham o'sha: ikki marta tez bosish, internet uzilib qayta yuborish,
 *   javob yo'qolib sahifa yangilangandan keyin qayta yuborish — bitta buyurtma. Mazmun o'zgarsa — yangi kalit (API
 *   ma'lum kalitga eski buyurtmani qaytaradi, tanasini solishtirmaydi). Narx imzoga kirmaydi (FE-08 bilan bir xil).
 * Buyurtma qabul qilingach o'chiriladi — keyingi buyurtma yangi urinish.
 */

const attemptKey = (productId: number) => `nafis:quick-order:v1:${productId}`;
const KEY_PATTERN = /^[A-Za-z0-9_-]{8,100}$/;
/** Xotira yopiq (maxfiy rejim) bo'lsa — shu sahifa ochiq turganda */
const memory = new Map<number, OrderAttempt>();

export function loadQuickAttempt(productId: number): OrderAttempt {
  try {
    const raw = window.sessionStorage.getItem(attemptKey(productId));
    if (raw) {
      const value = JSON.parse(raw) as Record<string, unknown> | null;
      if (value && typeof value.id === 'string' && KEY_PATTERN.test(value.id)) {
        const attempt: OrderAttempt = { id: value.id };
        const sent = value.idempotency as Record<string, unknown> | null | undefined;
        if (sent && typeof sent.signature === 'string' && typeof sent.key === 'string' && KEY_PATTERN.test(sent.key))
          attempt.idempotency = { signature: sent.signature, key: sent.key };
        return attempt;
      }
    }
  } catch {
    // Xotira yopiq yoki buzilgan yozuv — xotiradagisi yoki yangisi
  }
  const remembered = memory.get(productId);
  if (remembered) return remembered;
  const created: OrderAttempt = { id: newEventId() };
  saveQuickAttempt(productId, created);
  return created;
}

function saveQuickAttempt(productId: number, attempt: OrderAttempt) {
  memory.set(productId, attempt);
  try {
    window.sessionStorage.setItem(attemptKey(productId), JSON.stringify(attempt));
  } catch {
    // Maxfiy rejim — `memory`
  }
}

/** Shu mazmunli buyurtmaning `Idempotency-Key` i — yuborishdan oldin saqlanadi (javob yo'qolsa ham o'sha kalit) */
export function quickOrderIdempotencyKey(productId: number, body: CreateOrderBody): string {
  const attempt = loadQuickAttempt(productId);
  const signature = orderSignature(body);
  if (attempt.idempotency?.signature === signature) return attempt.idempotency.key;
  const key = newEventId();
  saveQuickAttempt(productId, { ...attempt, idempotency: { signature, key } });
  return key;
}

/** Buyurtma qabul qilindi — keyingisi yangi urinish (yangi InitiateCheckout va kalit) */
export function clearQuickAttempt(productId: number) {
  memory.delete(productId);
  try {
    window.sessionStorage.removeItem(attemptKey(productId));
  } catch {
    // e'tiborsiz
  }
}
