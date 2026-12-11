import type { CatalogQuery, CatalogSort } from '@/lib/api/types';

/**
 * Katalog filtrlari URL'da (TC7: havolani boshqa telefonda ochsa — xuddi shu natija). Kalit nomlari API
 * bilan bir xil (bosh sahifa «Barchasi»: `/catalog?isNew=1&sort=new`, `/catalog?isHit=1`), lekin sahifa
 * `searchParams` API ga hech qachon to'g'ridan-to'g'ri uzatilmaydi: faqat shu yerda tanilgan kalitlar o'qiladi
 * (utm va boshqalar tashlanadi), qiymatlar tekshiriladi va API ga `catalogApiQuery` orqali boradi.
 */

/** Bir sahifada (va har «Yana yuklash» da) shuncha mahsulot: «28 tadan 12 tasi» */
export const CATALOG_PAGE_SIZE = 12;
/** URL'dagi `page` ko'pi bilan (240 ta mahsulot) — `?page=999` serverga ortiqcha yuk bermaydi */
export const CATALOG_MAX_PAGES = 20;
/** API sxemasidagi narx chegarasi */
const MAX_PRICE = 2_000_000_000;

export const CATALOG_SORTS = [
  'popular',
  'cheap',
  'expensive',
  'new',
  'discount',
] as const satisfies readonly CatalogSort[];
export const DEFAULT_SORT: CatalogSort = 'popular';

/** Katalog sahifasidagi tanlov (kategoriya — sahifa yo'lida: `/catalog/<slug>`) */
export interface CatalogFilters {
  priceFrom?: number;
  priceTo?: number;
  inStock?: boolean;
  onSale?: boolean;
  isNew?: boolean;
  isHit?: boolean;
  /** Aksiya id'si (banner havolasi, aksiyalar sahifasi) */
  promotion?: number;
  sort: CatalogSort;
}

/** Olib tashlanadigan filtr chiplari (× bilan) */
export type FilterKey = 'price' | 'inStock' | 'onSale' | 'isNew' | 'isHit' | 'promotion';

export type SearchParamsInput = Record<string, string | string[] | undefined> | URLSearchParams;

export interface ParsedCatalogParams {
  filters: CatalogFilters;
  /** URL'dagi `page` — shuncha sahifa yuklangan («Yana yuklash» bosilgan) */
  page: number;
}

function read(input: SearchParamsInput, key: string): string | undefined {
  const value = input instanceof URLSearchParams ? (input.get(key) ?? undefined) : input[key];
  return (Array.isArray(value) ? value[0] : value)?.trim();
}

function readBool(input: SearchParamsInput, key: string): true | undefined {
  const value = read(input, key);
  return value === '1' || value === 'true' ? true : undefined;
}

/** «100 000», «100000» → 100000. Raqam bo'lmasa yoki chegaradan tashqarida — undefined */
export function parsePrice(value: string | null | undefined): number | undefined {
  const digits = (value ?? '').replace(/[\s ]/g, '');
  if (!/^\d{1,10}$/.test(digits)) return undefined;
  const number = Number(digits);
  return number <= MAX_PRICE ? number : undefined;
}

function readInt(input: SearchParamsInput, key: string): number | undefined {
  const value = read(input, key);
  if (!value || !/^\d{1,9}$/.test(value)) return undefined;
  const number = Number(value);
  return number > 0 ? number : undefined;
}

/**
 * Narx oralig'i: «dan» «gacha»dan katta bo'lsa — joyi almashtiriladi (API bunday so'rovga 400 beradi).
 * `swapped` — foydalanuvchiga xabar ko'rsatish uchun.
 */
export function normalizePriceRange(
  from: number | undefined,
  to: number | undefined,
): { priceFrom?: number; priceTo?: number; swapped: boolean } {
  if (from !== undefined && to !== undefined && from > to) return { priceFrom: to, priceTo: from, swapped: true };
  return { priceFrom: from, priceTo: to, swapped: false };
}

function isSort(value: string | undefined): value is CatalogSort {
  return (CATALOG_SORTS as readonly string[]).includes(value ?? '');
}

/** URL → filtrlar. Noto'g'ri qiymat jim tashlanadi (sahifa ochiladi, API 400 bermaydi). */
export function parseCatalogParams(input: SearchParamsInput): ParsedCatalogParams {
  const sort = read(input, 'sort');
  const { priceFrom, priceTo } = normalizePriceRange(
    parsePrice(read(input, 'priceFrom')),
    parsePrice(read(input, 'priceTo')),
  );
  const filters: CatalogFilters = {
    priceFrom,
    priceTo,
    inStock: readBool(input, 'inStock'),
    onSale: readBool(input, 'onSale'),
    isNew: readBool(input, 'isNew'),
    isHit: readBool(input, 'isHit'),
    promotion: readInt(input, 'promotion'),
    sort: isSort(sort) ? sort : DEFAULT_SORT,
  };
  return { filters: compact(filters), page: Math.min(readInt(input, 'page') ?? 1, CATALOG_MAX_PAGES) };
}

/** undefined/false qiymatli kalitlarni olib tashlaydi — ikki filtr obyektini solishtirish oson */
function compact(filters: CatalogFilters): CatalogFilters {
  const out: CatalogFilters = { sort: filters.sort };
  if (filters.priceFrom !== undefined) out.priceFrom = filters.priceFrom;
  if (filters.priceTo !== undefined) out.priceTo = filters.priceTo;
  if (filters.inStock) out.inStock = true;
  if (filters.onSale) out.onSale = true;
  if (filters.isNew) out.isNew = true;
  if (filters.isHit) out.isHit = true;
  if (filters.promotion !== undefined) out.promotion = filters.promotion;
  return out;
}

/**
 * Filtrlar → `?priceFrom=…&inStock=1&sort=cheap` (kalitlar doim bir xil tartibda — bir xil tanlov bir xil
 * havola). Standart saralash va 1-sahifa yozilmaydi. Hech narsa bo'lmasa — bo'sh satr.
 */
export function catalogSearch(filters: CatalogFilters, page = 1): string {
  const f = compact(filters);
  const params = new URLSearchParams();
  if (f.priceFrom !== undefined) params.set('priceFrom', String(f.priceFrom));
  if (f.priceTo !== undefined) params.set('priceTo', String(f.priceTo));
  if (f.inStock) params.set('inStock', '1');
  if (f.onSale) params.set('onSale', '1');
  if (f.isNew) params.set('isNew', '1');
  if (f.isHit) params.set('isHit', '1');
  if (f.promotion !== undefined) params.set('promotion', String(f.promotion));
  if (f.sort !== DEFAULT_SORT) params.set('sort', f.sort);
  if (page > 1) params.set('page', String(Math.min(page, CATALOG_MAX_PAGES)));
  const search = params.toString();
  return search ? `?${search}` : '';
}

/** Sahifa yo'li + filtrlar: `catalogHref('/uz/catalog/kiyim', filters)` */
export function catalogHref(path: string, filters: CatalogFilters, page = 1): string {
  return `${path}${catalogSearch(filters, page)}`;
}

/**
 * API so'rovi (`page`/`pageSize`siz). Faqat API sxemasidagi kalitlar — ortiqcha kalit 400 beradi.
 */
export function catalogApiQuery(filters: CatalogFilters, category?: string | null): CatalogQuery {
  const f = compact(filters);
  const query: CatalogQuery = { sort: f.sort };
  if (category) query.category = category;
  if (f.priceFrom !== undefined) query.priceFrom = f.priceFrom;
  if (f.priceTo !== undefined) query.priceTo = f.priceTo;
  if (f.inStock) query.inStock = true;
  if (f.onSale) query.onSale = true;
  if (f.isNew) query.isNew = true;
  if (f.isHit) query.isHit = true;
  if (f.promotion !== undefined) query.promotion = f.promotion;
  return query;
}

const API_KEYS = [
  'category',
  'priceFrom',
  'priceTo',
  'inStock',
  'onSale',
  'promotion',
  'isNew',
  'isHit',
  'sort',
  'page',
  'pageSize',
  'exclude',
] as const satisfies readonly (keyof CatalogQuery)[];

/**
 * `GET /catalog/products` uchun aniq kalitlar ro'yxati: obyektda boshqa narsa bo'lsa ham (masalan
 * serverdan kelgan props) API ga faqat shular boradi. Bo'sh qiymatlar tashlanadi.
 */
export function pickCatalogQuery(query: CatalogQuery): CatalogQuery {
  const out: Record<string, string | number | boolean> = {};
  for (const key of API_KEYS) {
    const value = query[key];
    if (value !== undefined && value !== null && value !== '' && value !== false) out[key] = value;
  }
  return out as CatalogQuery;
}

/** «Filtr» tugmasidagi son: tanlangan filtrlar (narx oralig'i — bitta) */
export function activeFilterCount(filters: CatalogFilters): number {
  const f = compact(filters);
  return (
    (f.priceFrom !== undefined || f.priceTo !== undefined ? 1 : 0) +
    (f.inStock ? 1 : 0) +
    (f.onSale ? 1 : 0) +
    (f.isNew ? 1 : 0) +
    (f.isHit ? 1 : 0) +
    (f.promotion !== undefined ? 1 : 0)
  );
}

/** Bitta filtrni olib tashlash (chipdagi ×) */
export function removeFilter(filters: CatalogFilters, key: FilterKey): CatalogFilters {
  const next = { ...filters };
  if (key === 'price') {
    delete next.priceFrom;
    delete next.priceTo;
  } else {
    delete next[key];
  }
  return compact(next);
}

/** Hamma filtrlar tozalanadi, saralash qoladi */
export function clearFilters(filters: CatalogFilters): CatalogFilters {
  return { sort: filters.sort };
}

/** Ikki tanlov bir xilmi (filtr oynasida «o'zgarish bormi») */
export function sameFilters(a: CatalogFilters, b: CatalogFilters): boolean {
  return catalogSearch(a) === catalogSearch(b);
}
