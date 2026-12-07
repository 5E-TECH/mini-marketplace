import type { PurchaseTracking } from '@/lib/api/orders';
import { readCookie, trackMetaEvent, type MetaEventData } from './track';

/**
 * Buyurtma hodisalari (TZ 7): `InitiateCheckout` — buyurtma formasi ochilganda, `Purchase` — buyurtma qabul
 * qilinganda. Ikkalasi ham bir marta: sahifa yangilansa, orqaga qaytilsa yoki React effekti ikki marta ishlasa ham.
 *
 * - InitiateCheckout: Pixel + server nusxasi (`trackMetaEvent`, bitta eventId). Bir martalik kalit — buyurtma
 *   urinishining kaliti (savatda Idempotency-Key): yangi urinish — yangi hodisa.
 * - Purchase: faqat Pixel, buyurtmaning `eventId` si bilan. Server nusxasini API buyurtma yaratilganda o'zi yuboradi
 *   (META-03) — Meta ikkalasini bitta hodisa deb hisoblaydi. Rahmat sahifasi API si `alreadySent` beradi (birinchi
 *   ochilishda `false`); brauzer xotirasidagi belgi orqaga/oldinga o'tishda (eski RSC javobi qayta chizilganda)
 *   ikkinchi marta yuborilishidan saqlaydi.
 */

const SENT_KEY = 'nafis:meta-sent:v1';
const SENT_MAX = 50;

/** Shu sahifa ochiq turganda yuborilganlar (xotira ishlamasa ham ikkinchi marta yuborilmaydi) */
const sentInMemory = new Set<string>();

function readSent(): string[] {
  try {
    const raw = window.localStorage.getItem(SENT_KEY);
    const list: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.filter((item): item is string => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

function wasSent(key: string): boolean {
  return sentInMemory.has(key) || readSent().includes(key);
}

function markSent(key: string) {
  sentInMemory.add(key);
  try {
    const list = readSent().filter((item) => item !== key);
    list.push(key);
    window.localStorage.setItem(SENT_KEY, JSON.stringify(list.slice(-SENT_MAX)));
  } catch {
    // Maxfiy rejim — xotiradagi belgi yetadi
  }
}

/**
 * `InitiateCheckout` — `attemptKey` uchun bir marta. Qaytaradi: yuborildimi.
 * `attemptKey` — buyurtma urinishining kaliti (savatda — Idempotency-Key).
 */
export function trackInitiateCheckout(attemptKey: string, data: MetaEventData): boolean {
  if (typeof window === 'undefined') return false;
  const key = `ic:${attemptKey}`;
  if (wasSent(key)) return false;
  markSent(key);
  trackMetaEvent('InitiateCheckout', data);
  return true;
}

/**
 * Pixel `Purchase` — buyurtmaning `eventId` si bilan bir marta. `alreadySent` (API) `true` bo'lsa yuborilmaydi.
 * Qaytaradi: yuborildimi.
 */
export function trackPurchase(purchase: PurchaseTracking & { alreadySent?: boolean }, orderNumber: number): boolean {
  if (typeof window === 'undefined' || purchase.alreadySent) return false;
  const key = `purchase:${purchase.eventId}`;
  if (wasSent(key)) return false;
  markSent(key);
  try {
    window.fbq?.(
      'track',
      'Purchase',
      {
        value: purchase.value,
        currency: purchase.currency,
        content_ids: purchase.contentIds,
        content_type: 'product',
        num_items: purchase.numItems,
        order_id: String(orderNumber),
      },
      { eventID: purchase.eventId },
    );
  } catch {
    // Pixel xatosi sahifaga ta'sir qilmaydi
  }
  return true;
}

/** Buyurtma bilan yuboriladigan Meta ma'lumoti (server Purchase uchun): `_fbp`, `_fbc` va sahifa manzili */
export function purchaseVisitor(): { fbp?: string; fbc?: string; pageUrl?: string } {
  if (typeof window === 'undefined') return {};
  const visitor: { fbp?: string; fbc?: string; pageUrl?: string } = { pageUrl: window.location.href.slice(0, 2000) };
  const fbp = readCookie('_fbp');
  const fbc = readCookie('_fbc');
  if (fbp) visitor.fbp = fbp.slice(0, 500);
  if (fbc) visitor.fbc = fbc.slice(0, 500);
  return visitor;
}

/** Testlar uchun: xotiradagi «yuborilgan» belgilarini tozalash */
export function resetMetaSentMemory() {
  sentInMemory.clear();
}
