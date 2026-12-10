import type { CreateOrderBody, DeliveryMethod, DeliveryZone } from '@/lib/api/orders';
import { newEventId } from '@/lib/meta/track';

/**
 * Buyurtma urinishi (savat sahifasi) — tab ichida (`sessionStorage`) saqlanadi:
 *
 * - `attemptKey` — InitiateCheckout'ning bir martalik kaliti. Buyurtma qabul qilingach o'chiriladi va `localStorage` da
 *   «yakunlangan» deb belgilanadi: tab nusxasi (`sessionStorage` ko'chgan) o'sha kalitni meros oladi, boshqa tabda
 *   buyurtma qabul qilingach esa unda yangi urinish boshlanadi — keyingi buyurtmasi ham o'z InitiateCheckout'ini oladi.
 * - `sent` — oxirgi yuborilgan buyurtma mazmuni (`orderFingerprint`) va uning Idempotency-Key'i. Mazmun o'zgarmasa
 *   kalit ham o'zgarmaydi: 3 marta tez bosish, internet uzilib qayta yuborish, sahifani yangilab qayta yuborish —
 *   bitta buyurtma. Yangi mazmun — har doim yangi kalit: API ma'lum kalitga eski buyurtmani qaytaradi (tanasini
 *   solishtirmaydi). Shuning uchun kalit `attemptKey` dan olinmaydi: tab nusxalanganda (`sessionStorage` ko'chadi)
 *   ikkala tabda bir xil bo'lardi — ikkinchi tabdagi boshqa buyurtma birinchisining «qabul qilindi»si bo'lib
 *   jim yo'qolardi.
 * - `draft` — forma qiymatlari: oferta yoki boshqa sahifaga o'tib qaytganda, sahifa yangilanganda yo'qolmaydi.
 *   Tab yopilganda brauzer o'zi o'chiradi; buyurtma qabul qilingach — biz.
 */

const STORAGE_KEY = 'nafis:checkout:v1';
/** Qabul qilingan buyurtmalarning urinish kalitlari (hamma tablar uchun umumiy) — oxirgilari */
const DONE_KEY = 'nafis:checkout-done:v1';
const DONE_MAX = 20;

export interface CheckoutDraft {
  name: string;
  /** Faqat raqamlar, +998 siz */
  phone: string;
  method: DeliveryMethod;
  zone: DeliveryZone;
  address: string;
  comment: string;
}

export const EMPTY_DRAFT: CheckoutDraft = {
  name: '',
  phone: '',
  method: 'COURIER',
  zone: 'TASHKENT_CITY',
  address: '',
  comment: '',
};

interface Stored {
  attemptKey: string;
  draft: CheckoutDraft;
  sent?: { key: string; fingerprint: string };
}

const METHODS: readonly DeliveryMethod[] = ['COURIER', 'PICKUP'];
/** Kuryer hududlari (API `deliveryZone`) — tanlov ro'yxati shu tartibda */
export const DELIVERY_ZONES: readonly DeliveryZone[] = ['TASHKENT_CITY', 'TASHKENT_REGION', 'OTHER'];
const KEY_PATTERN = /^[A-Za-z0-9_-]{8,100}$/;

/** Forma maydonlari chegaralari (API sxemasi) */
export const NAME_MAX = 100;
export const ADDRESS_MAX = 500;
export const COMMENT_MAX = 1000;

let memory: Stored | null = null;

function text(value: unknown, max: number): string {
  return typeof value === 'string' ? value.slice(0, max) : '';
}

function parseDraft(value: unknown): CheckoutDraft {
  const raw = (value && typeof value === 'object' ? value : {}) as Partial<Record<keyof CheckoutDraft, unknown>>;
  return {
    name: text(raw.name, NAME_MAX),
    phone: text(raw.phone, 50).replace(/\D/g, '').slice(0, 9),
    method: METHODS.includes(raw.method as DeliveryMethod) ? (raw.method as DeliveryMethod) : EMPTY_DRAFT.method,
    zone: DELIVERY_ZONES.includes(raw.zone as DeliveryZone) ? (raw.zone as DeliveryZone) : EMPTY_DRAFT.zone,
    address: text(raw.address, ADDRESS_MAX),
    comment: text(raw.comment, COMMENT_MAX),
  };
}

function read(): Stored | null {
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as Partial<Stored> | null;
    if (!data || typeof data.attemptKey !== 'string' || !KEY_PATTERN.test(data.attemptKey)) return null;
    const sent =
      data.sent &&
      typeof data.sent.key === 'string' &&
      KEY_PATTERN.test(data.sent.key) &&
      typeof data.sent.fingerprint === 'string'
        ? { key: data.sent.key, fingerprint: data.sent.fingerprint }
        : undefined;
    return { attemptKey: data.attemptKey, draft: parseDraft(data.draft), ...(sent ? { sent } : {}) };
  } catch {
    return null;
  }
}

function write(value: Stored) {
  memory = value;
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(value));
  } catch {
    // Maxfiy rejim — `memory` dagi qiymat shu sahifada ishlaydi
  }
}

function doneAttempts(): string[] {
  try {
    const list: unknown = JSON.parse(window.localStorage.getItem(DONE_KEY) ?? '[]');
    return Array.isArray(list) ? list.filter((key): key is string => typeof key === 'string') : [];
  } catch {
    return [];
  }
}

function markDone(attemptKey: string) {
  try {
    const list = doneAttempts().filter((key) => key !== attemptKey);
    list.push(attemptKey);
    window.localStorage.setItem(DONE_KEY, JSON.stringify(list.slice(-DONE_MAX)));
  } catch {
    // Maxfiy rejim — tab nusxasi eski kalit bilan qoladi (faqat InitiateCheckout takrorlanmaydi)
  }
}

/**
 * Joriy urinish (yo'q bo'lsa — yangisi yaratiladi va saqlanadi). Urinish boshqa tabda (nusxada) yakunlangan bo'lsa —
 * forma qoladi, kalitlar yangi: oldingi buyurtmaning `sent` i ham tashlanadi (bir xil buyurtma keyin yana berilsa,
 * eski buyurtma qaytib, yangisi jim yo'qolmasin).
 */
export function loadCheckout(): Stored {
  const stored = read() ?? memory;
  if (stored && !doneAttempts().includes(stored.attemptKey)) return stored;
  const created: Stored = { attemptKey: newEventId(), draft: stored?.draft ?? { ...EMPTY_DRAFT } };
  write(created);
  return created;
}

export function saveCheckoutDraft(draft: CheckoutDraft) {
  write({ ...loadCheckout(), draft: parseDraft(draft) });
}

/**
 * Buyurtma mazmuni: mijoz, yetkazish, izoh va mahsulotlar (miqdori bilan). Narx kirmaydi — 409 PRICE_CHANGED dan
 * keyingi qayta yuborish o'sha urinish; reklama manbasi, Meta va `confirmDuplicate` ham kirmaydi.
 */
export function orderFingerprint(body: CreateOrderBody): string {
  return JSON.stringify([
    body.customerName,
    body.phone,
    body.deliveryMethod,
    body.deliveryZone ?? null,
    body.address ?? null,
    body.comment ?? null,
    body.items.map((item) => [item.productId, item.quantity]).sort((a, b) => a[0]! - b[0]!),
  ]);
}

/**
 * Shu mazmunli buyurtmaning Idempotency-Key'i: oldingi yuborish bilan bir xil bo'lsa — o'sha, aks holda yangisi.
 * Yuborishdan oldin saqlanadi — javob yo'qolib sahifa yangilansa ham o'sha kalit.
 */
export function idempotencyKeyFor(fingerprint: string): string {
  const current = loadCheckout();
  if (current.sent?.fingerprint === fingerprint) return current.sent.key;
  const key = newEventId();
  write({ ...current, sent: { key, fingerprint } });
  return key;
}

/** Buyurtma qabul qilindi — keyingisi yangi kalit va bo'sh forma bilan; tab nusxalari ham yangi urinishga o'tadi */
export function clearCheckout() {
  const current = read() ?? memory;
  if (current) markDone(current.attemptKey);
  memory = null;
  try {
    window.sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // e'tiborsiz
  }
}
