import { NAME_MAX, ADDRESS_MAX, type OrderFormValues } from './form';

/**
 * Forma qoralamasi: internet uzilsa, oferta sahifasiga o'tib qaytsa yoki ichki brauzer sahifani qayta yuklasa ham
 * kiritilgan ism, telefon, manzil va miqdor yo'qolmaydi. `sessionStorage` — faqat shu tabda, tab yopilsa o'chadi;
 * buyurtma qabul qilingach tozalanadi.
 */

const key = (productId: number) => `nafis:order-draft:v1:${productId}`;
const attemptKey = (productId: number) => `nafis:order-attempt:v1:${productId}`;

export function loadDraft(productId: number): Partial<OrderFormValues> | null {
  try {
    const raw = window.sessionStorage.getItem(key(productId));
    if (!raw) return null;
    const value = JSON.parse(raw) as Record<string, unknown>;
    const draft: Partial<OrderFormValues> = {};
    if (typeof value.name === 'string') draft.name = value.name.slice(0, NAME_MAX);
    if (typeof value.phone === 'string' && /^\d{0,9}$/.test(value.phone)) draft.phone = value.phone;
    if (typeof value.address === 'string') draft.address = value.address.slice(0, ADDRESS_MAX);
    if (typeof value.quantity === 'number' && Number.isInteger(value.quantity) && value.quantity > 0)
      draft.quantity = value.quantity;
    return draft;
  } catch {
    return null;
  }
}

export function saveDraft(productId: number, values: OrderFormValues): void {
  try {
    const empty = !values.name && !values.phone && !values.address && values.quantity === 1;
    if (empty) window.sessionStorage.removeItem(key(productId));
    else window.sessionStorage.setItem(key(productId), JSON.stringify(values));
  } catch {
    // Xotira yopiq (maxfiy rejim) — forma xotirada turadi
  }
}

/** Qoralama va buyurtma urinishi — buyurtma qabul qilingach */
export function clearDraft(productId: number): void {
  try {
    window.sessionStorage.removeItem(key(productId));
    window.sessionStorage.removeItem(attemptKey(productId));
  } catch {
    // e'tiborsiz
  }
}

/**
 * Buyurtma urinishi — qoralama bilan birga yashaydi (sahifa qayta yuklansa, oferta sahifasidan qaytilsa ham):
 * - `id` — Meta `InitiateCheckout` shu urinish uchun bir marta ketadi;
 * - `idempotency` — oxirgi yuborilgan ma'lumot imzosi va `Idempotency-Key`. Javob yo'qolib sahifa qayta yuklansa,
 *   o'sha ma'lumot o'sha kalit bilan ketadi — API birinchi buyurtmani qaytaradi, ikkinchisi yaratilmaydi.
 */
export interface OrderAttempt {
  id: string;
  idempotency?: { signature: string; key: string };
}

export function loadAttempt(productId: number): OrderAttempt | null {
  try {
    const raw = window.sessionStorage.getItem(attemptKey(productId));
    if (!raw) return null;
    const value = JSON.parse(raw) as Record<string, unknown>;
    if (typeof value.id !== 'string' || !value.id) return null;
    const attempt: OrderAttempt = { id: value.id };
    const sent = value.idempotency as Record<string, unknown> | null | undefined;
    if (sent && typeof sent.signature === 'string' && typeof sent.key === 'string' && sent.key)
      attempt.idempotency = { signature: sent.signature, key: sent.key };
    return attempt;
  } catch {
    return null;
  }
}

export function saveAttempt(productId: number, attempt: OrderAttempt): void {
  try {
    window.sessionStorage.setItem(attemptKey(productId), JSON.stringify(attempt));
  } catch {
    // Xotira yopiq — urinish shu sahifa ochiq turganda xotirada
  }
}
