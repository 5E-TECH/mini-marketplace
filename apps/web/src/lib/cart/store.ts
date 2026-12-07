import { useSyncExternalStore } from 'react';

/**
 * Savat brauzerda (localStorage) saqlanadi: sahifa yangilansa yoki yopib ochilsa ham yo'qolmaydi.
 * Narx bu yerda faqat «mijoz ko'rgan narx» — haqiqiy narxni server beradi (`POST /cart/quote`).
 *
 * Bir nechta oyna ochiq bo'lsa ham soni bir xil: boshqa oynadagi o'zgarish `storage` hodisasi bilan keladi.
 */

export interface CartItem {
  productId: number;
  quantity: number;
  /** Mijoz savatga qo'shgan paytdagi narx — «narx o'zgardi» xabari uchun */
  price?: number;
}

/** API cheklovlari (apps/api/src/orders/order.schemas.ts) */
export const CART_MAX_QUANTITY = 99;
export const CART_MAX_ITEMS = 50;

export const CART_STORAGE_KEY = 'nafis:cart:v1';
const CHANGE_EVENT = 'nafis:cart-change';
const EMPTY: readonly CartItem[] = Object.freeze([]);

function isPositiveInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0;
}

/** Saqlangan qiymatni tekshiradi: buzilgan yoki eski format bo'lsa — bo'sh savat */
export function parseCart(raw: string | null): CartItem[] {
  if (!raw) return [];
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return [];
  }
  const items = (data as { items?: unknown } | null)?.items;
  if (!Array.isArray(items)) return [];

  const seen = new Set<number>();
  const result: CartItem[] = [];
  for (const entry of items as Partial<CartItem>[]) {
    if (!entry || !isPositiveInt(entry.productId) || !isPositiveInt(entry.quantity) || seen.has(entry.productId)) {
      continue;
    }
    seen.add(entry.productId);
    const item: CartItem = { productId: entry.productId, quantity: Math.min(entry.quantity, CART_MAX_QUANTITY) };
    if (typeof entry.price === 'number' && Number.isInteger(entry.price) && entry.price >= 0) item.price = entry.price;
    result.push(item);
    if (result.length === CART_MAX_ITEMS) break;
  }
  return result;
}

function storage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    // Safari maxfiy rejimi yoki cookie'lar bloklangan
    return null;
  }
}

let cachedRaw: string | null | undefined;
let cachedItems: readonly CartItem[] = EMPTY;

/** Joriy savat. Qiymat o'zgarmaguncha bir xil massiv qaytadi (useSyncExternalStore talabi). */
export function getCart(): readonly CartItem[] {
  let raw: string | null = null;
  try {
    raw = storage()?.getItem(CART_STORAGE_KEY) ?? null;
  } catch {
    raw = null;
  }
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    const items = parseCart(raw);
    cachedItems = items.length ? Object.freeze(items) : EMPTY;
  }
  return cachedItems;
}

function save(items: CartItem[]) {
  const store = storage();
  if (!store) return;
  try {
    if (items.length) store.setItem(CART_STORAGE_KEY, JSON.stringify({ items }));
    else store.removeItem(CART_STORAGE_KEY);
  } catch {
    // Xotira to'lgan — savat shu sahifada o'zgarmaydi
    return;
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

/** Mahsulot qo'shadi (bor bo'lsa — miqdori oshadi, 99 dan oshmaydi) */
export function addToCart(productId: number, quantity = 1, price?: number) {
  if (!isPositiveInt(productId) || !isPositiveInt(quantity)) return;
  const items = getCart().map((item) => ({ ...item }));
  const existing = items.find((item) => item.productId === productId);
  if (existing) {
    existing.quantity = Math.min(existing.quantity + quantity, CART_MAX_QUANTITY);
    if (price !== undefined) existing.price = price;
  } else {
    if (items.length >= CART_MAX_ITEMS) return;
    items.push({
      productId,
      quantity: Math.min(quantity, CART_MAX_QUANTITY),
      ...(price !== undefined ? { price } : {}),
    });
  }
  save(items);
}

/** Miqdorni o'rnatadi; 0 — savatdan olib tashlaydi */
export function setCartQuantity(productId: number, quantity: number) {
  const items = getCart()
    .map((item) =>
      item.productId === productId
        ? { ...item, quantity: Math.min(Math.max(0, Math.trunc(quantity)), CART_MAX_QUANTITY) }
        : item,
    )
    .filter((item) => item.quantity > 0);
  save(items);
}

export function removeFromCart(productId: number) {
  save(getCart().filter((item) => item.productId !== productId));
}

export function clearCart() {
  save([]);
}

export function subscribeCart(onChange: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === CART_STORAGE_KEY) onChange();
  };
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener('storage', onStorage);
  };
}

export function cartCount(items: readonly CartItem[]): number {
  return items.reduce((sum, item) => sum + item.quantity, 0);
}

/** Belgida ko'rsatiladigan son: 120 → «99+» */
export function formatCartCount(count: number): string {
  return count > 99 ? '99+' : String(count);
}

const serverSnapshot = () => EMPTY;

/** Savatdagi mahsulotlar. Server render paytida — bo'sh (savat faqat brauzerda). */
export function useCart(): readonly CartItem[] {
  return useSyncExternalStore(subscribeCart, getCart, serverSnapshot);
}

/** Savatdagi jami dona soni */
export function useCartCount(): number {
  return cartCount(useCart());
}
