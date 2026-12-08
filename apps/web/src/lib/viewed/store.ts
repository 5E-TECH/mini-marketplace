import { useSyncExternalStore } from 'react';
import { LOCALES, type Locale } from '@/i18n/config';
import { cleanSnapshot } from '@/lib/cart/store';

/**
 * «Siz koʻrgan mahsulotlar» (SiteStates, bo'sh savat): mahsulot sahifasi ochilganda brauzerda (`localStorage`)
 * yoziladi, server ko'rmaydi. Ko'rinish uchun kerakli hammasi — nom, slug, kichik rasm, narx va aksiya muddati —
 * yozuvning o'zida: bo'sh savat API so'rovisiz chiziladi. Aksiya muddati o'tgan bo'lsa oddiy narx ko'rsatiladi.
 * Nom har til uchun alohida (`names`): mahsulot qaysi tilda ochilgan bo'lsa — shu tildagisi yoziladi, boshqa tilda
 * esa (o'sha tilda hali ochilmagan bo'lsa) oxirgi ko'rilgan nom (`name`).
 */
export interface ViewedProduct {
  productId: number;
  slug: string;
  /** Oxirgi ko'rilgan tildagi nom (shu tilda nom yo'q bo'lsa — shu) */
  name: string;
  /** Tillar bo'yicha nomlar */
  names?: Partial<Record<Locale, string>>;
  /** Chegirmasiz narx */
  price: number;
  salePrice?: number;
  saleEndsAt?: string;
  image?: string;
  /** Oxirgi ko'rilgan payt (epoch ms) */
  viewedAt: number;
}

export const VIEWED_STORAGE_KEY = 'nafis:viewed:v1';
/** Saqlanadigan yozuvlar soni (eng yangilari) */
export const VIEWED_MAX = 8;
/** Shundan eski yozuvlar ko'rsatilmaydi — narx va mavjudlik eskirgan bo'lishi mumkin */
export const VIEWED_TTL_MS = 30 * 24 * 60 * 60 * 1000;

const CHANGE_EVENT = 'nafis:viewed-change';
const EMPTY: readonly ViewedProduct[] = Object.freeze([]);

const isPositiveInt = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value > 0;
const isPrice = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0;

function cleanEntry(entry: Partial<ViewedProduct> | null | undefined): ViewedProduct | null {
  if (!entry || !isPositiveInt(entry.productId) || !isPrice(entry.price) || !isPositiveInt(entry.viewedAt)) return null;
  const snapshot = cleanSnapshot(entry);
  if (!snapshot.name || !snapshot.slug) return null;
  const item: ViewedProduct = {
    productId: entry.productId,
    slug: snapshot.slug,
    name: snapshot.name,
    price: entry.price,
    viewedAt: entry.viewedAt,
  };
  const names: Partial<Record<Locale, string>> = {};
  for (const locale of LOCALES) {
    const name = cleanSnapshot({ name: entry.names?.[locale] }).name;
    if (name) names[locale] = name;
  }
  if (Object.keys(names).length) item.names = names;
  if (snapshot.image) item.image = snapshot.image;
  if (isPrice(entry.salePrice) && entry.salePrice < entry.price) {
    item.salePrice = entry.salePrice;
    if (typeof entry.saleEndsAt === 'string' && Number.isFinite(Date.parse(entry.saleEndsAt)))
      item.saleEndsAt = entry.saleEndsAt;
  }
  return item;
}

/** `localStorage` dagi matn → tekshirilgan yozuvlar (buzilgan yoki begona qiymatlar tashlanadi) */
export function parseViewed(raw: string | null): ViewedProduct[] {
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
  const result: ViewedProduct[] = [];
  for (const entry of items as Partial<ViewedProduct>[]) {
    const item = cleanEntry(entry);
    if (!item || seen.has(item.productId)) continue;
    seen.add(item.productId);
    result.push(item);
    if (result.length === VIEWED_MAX) break;
  }
  return result;
}

function storage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

let cachedRaw: string | null | undefined;
let cachedItems: readonly ViewedProduct[] = EMPTY;

/** Ko'rilgan mahsulotlar, eng yangisi birinchi (o'zgarmaguncha bir xil massiv — `useSyncExternalStore` uchun) */
export function getViewed(): readonly ViewedProduct[] {
  let raw: string | null = null;
  try {
    raw = storage()?.getItem(VIEWED_STORAGE_KEY) ?? null;
  } catch {
    raw = null;
  }
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    const items = parseViewed(raw);
    cachedItems = items.length ? Object.freeze(items) : EMPTY;
  }
  return cachedItems;
}

/** Mahsulot sahifasidagi ma'lumot: nom — `locale` tilida */
export type ViewedInput = Omit<ViewedProduct, 'viewedAt' | 'names'> & { locale?: Locale };

/**
 * Mahsulot ko'rildi: ro'yxat boshiga (takror bo'lsa — ko'chiriladi), ko'pi bilan `VIEWED_MAX` ta. Boshqa tildagi
 * nom (avval o'sha tilda ko'rilgan bo'lsa) saqlanadi.
 */
export function rememberViewed({ locale, ...product }: ViewedInput, now = Date.now()): void {
  const previous = getViewed().find((entry) => entry.productId === product.productId);
  const names = { ...previous?.names, ...(locale ? { [locale]: product.name } : {}) };
  const item = cleanEntry({ ...product, names, viewedAt: now });
  const store = storage();
  if (!item || !store) return;
  const items = [item, ...getViewed().filter((entry) => entry.productId !== item.productId)].slice(0, VIEWED_MAX);
  try {
    store.setItem(VIEWED_STORAGE_KEY, JSON.stringify({ items }));
  } catch {
    // Xotira to'lgan yoki bloklangan — ro'yxatsiz ham sayt ishlaydi
    return;
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function subscribeViewed(onChange: () => void): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === VIEWED_STORAGE_KEY) onChange();
  };
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener('storage', onStorage);
  };
}

const serverSnapshot = (): readonly ViewedProduct[] => EMPTY;

/** Ko'rilgan mahsulotlar (server va gidratsiyada — bo'sh) */
export function useViewed(): readonly ViewedProduct[] {
  return useSyncExternalStore(subscribeViewed, getViewed, serverSnapshot);
}

/** Joriy tildagi nom; bu tilda hali ko'rilmagan bo'lsa — oxirgi ko'rilgan (boshqa tildagi) nom */
export function viewedName(item: ViewedProduct, locale: Locale): string {
  return item.names?.[locale] ?? item.name;
}

/** Ko'rsatiladiganlar: `now` dan `VIEWED_TTL_MS` ichida ko'rilgan, `exclude` dagi mahsulotlarsiz */
export function recentViewed(
  items: readonly ViewedProduct[],
  now: number,
  exclude: ReadonlySet<number> = new Set(),
): ViewedProduct[] {
  return items.filter((item) => now - item.viewedAt <= VIEWED_TTL_MS && !exclude.has(item.productId));
}
