import { useSyncExternalStore } from 'react';

/**
 * Savat brauzerda (localStorage) saqlanadi: sahifa yangilansa yoki yopib ochilsa ham yo'qolmaydi.
 * Narx bu yerda faqat «mijoz ko'rgan narx» — haqiqiy narxni server beradi (`POST /cart/quote`).
 *
 * Bir nechta oyna ochiq bo'lsa ham soni bir xil: boshqa oynadagi o'zgarish `storage` hodisasi bilan keladi.
 */

/**
 * Savatga qo'shilgan paytdagi ko'rinish (FE-10): savat sahifasi server javobini kutmasdan chiziladi, internet
 * bo'lmaganda ham mahsulot nomi va rasmi ko'rinadi. Narx va nomning haqiqiysi baribir `POST /cart/quote` dan.
 */
export interface CartSnapshot {
  name?: string;
  slug?: string;
  /** Asosiy rasm manzili */
  image?: string;
  /** Chegirmasiz narx (chegirma bo'lmasa — `price` bilan bir xil) */
  basePrice?: number;
}

export interface CartItem extends CartSnapshot {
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

function isPrice(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

const SNAPSHOT_TEXT_MAX = 300;
const SNAPSHOT_URL_MAX = 2000;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Ko'rinish maydonlarini tekshiradi: noto'g'ri qiymat tashlab yuboriladi (savat buzilmaydi) */
export function cleanSnapshot(entry: Partial<CartSnapshot> | null | undefined): CartSnapshot {
  const snapshot: CartSnapshot = {};
  if (!entry) return snapshot;
  if (typeof entry.name === 'string' && entry.name.trim())
    snapshot.name = entry.name.trim().slice(0, SNAPSHOT_TEXT_MAX);
  if (typeof entry.slug === 'string' && entry.slug.length <= SNAPSHOT_TEXT_MAX && SLUG.test(entry.slug)) {
    snapshot.slug = entry.slug;
  }
  // Faqat http(s) yoki sayt ichidagi yo'l — `javascript:` va boshqa sxemalar rasm manziliga tushmaydi
  if (
    typeof entry.image === 'string' &&
    entry.image.length <= SNAPSHOT_URL_MAX &&
    (/^https?:\/\//i.test(entry.image) || /^\/(?!\/)/.test(entry.image))
  ) {
    snapshot.image = entry.image;
  }
  if (isPrice(entry.basePrice)) snapshot.basePrice = entry.basePrice;
  return snapshot;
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
    if (isPrice(entry.price)) item.price = entry.price;
    Object.assign(item, cleanSnapshot(entry));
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

/**
 * Mahsulot qo'shadi (bor bo'lsa — miqdori oshadi, 99 dan oshmaydi).
 * `snapshot` — savat sahifasi uchun nom, slug, rasm va chegirmasiz narx (ixtiyoriy).
 */
export function addToCart(productId: number, quantity = 1, price?: number, snapshot?: CartSnapshot) {
  if (!isPositiveInt(productId) || !isPositiveInt(quantity)) return;
  const items = getCart().map((item) => ({ ...item }));
  const existing = items.find((item) => item.productId === productId);
  const view = cleanSnapshot(snapshot);
  if (existing) {
    existing.quantity = Math.min(existing.quantity + quantity, CART_MAX_QUANTITY);
    if (price !== undefined) existing.price = price;
    Object.assign(existing, view);
  } else {
    if (items.length >= CART_MAX_ITEMS) return;
    items.push({
      productId,
      quantity: Math.min(quantity, CART_MAX_QUANTITY),
      ...(price !== undefined ? { price } : {}),
      ...view,
    });
  }
  save(items);
}

/** Savatdagi mahsulotning yangilanadigan maydonlari (server javobidan) */
export interface CartItemPatch extends CartSnapshot {
  productId: number;
  price?: number;
  quantity?: number;
}

/**
 * Server javobi bilan savatni moslaydi: narx («mijoz ko'rgan narx» endi yangisi), nom, slug va (qoldiq yetmasa)
 * miqdor. Hech narsa o'zgarmasa yozilmaydi — keraksiz `change` hodisasi va qayta so'rov bo'lmaydi.
 */
export function updateCartItems(patches: readonly CartItemPatch[]) {
  const byId = new Map(patches.map((patch) => [patch.productId, patch]));
  let changed = false;
  const items = getCart().map((item) => {
    const patch = byId.get(item.productId);
    if (!patch) return item;
    const next: CartItem = { ...item, ...cleanSnapshot(patch) };
    if (isPrice(patch.price)) next.price = patch.price;
    if (isPositiveInt(patch.quantity)) next.quantity = Math.min(patch.quantity, CART_MAX_QUANTITY);
    const same = (Object.keys(next) as (keyof CartItem)[]).every((key) => next[key] === item[key]);
    if (same && Object.keys(next).length === Object.keys(item).length) return item;
    changed = true;
    return next;
  });
  if (changed) save(items);
}

/** Bir nechta mahsulotni olib tashlaydi (buyurtma berilgandan keyin — buyurtmaga kirganlari) */
export function removeCartItems(productIds: readonly number[]) {
  const remove = new Set(productIds);
  const items = getCart();
  const rest = items.filter((item) => !remove.has(item.productId));
  if (rest.length !== items.length) save(rest);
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
