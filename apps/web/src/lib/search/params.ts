import { localePath, type Locale } from '@/i18n/config';
import { CATALOG_MAX_PAGES, CATALOG_PAGE_SIZE, type SearchParamsInput } from '@/lib/catalog/params';
import { clipQuery } from './key';

/**
 * Qidiruv natijalari sahifasi URL'i (TC7: havolani yangilasa yoki ulashsa — o'sha so'rov va tanlov):
 * `/uz/search?q=futbolka&category=futbolkalar&onSale=1&sort=cheap&page=2`. Kalitlar API bilan bir xil, lekin
 * sahifa `searchParams` API ga to'g'ridan-to'g'ri uzatilmaydi (API sxemasi qat'iy, ortiqcha kalit — 400):
 * faqat shu yerda tanilgan qiymatlar o'qiladi va tekshiriladi.
 */

export const SEARCH_SORTS = ['relevance', 'cheap', 'expensive', 'new'] as const;
export type SearchSort = (typeof SEARCH_SORTS)[number];
export const DEFAULT_SEARCH_SORT: SearchSort = 'relevance';

/** Katalogdagidek: bir sahifada va har «Yana yuklash» da 12 ta, URL'dagi `page` ko'pi bilan 20 */
export const SEARCH_PAGE_SIZE = CATALOG_PAGE_SIZE;
export const SEARCH_MAX_PAGES = CATALOG_MAX_PAGES;

/** Kategoriya slugi (API: 1–120 belgi, kichik harf) */
const SLUG = /^[a-z0-9][a-z0-9-]{0,119}$/;

export interface SearchState {
  /** So'rov: bosh-oxiridagi bo'sh joysiz, 200 belgigacha. Bo'sh — qidiruv yuborilmaydi */
  q: string;
  /** Natijalar shu kategoriyada (ota — bolalari bilan) */
  category?: string;
  /** Faqat aksiyadagilar */
  onSale?: true;
  sort: SearchSort;
}

/** API ga boradigan so'rov (`page`/`pageSize`siz) — faqat `GET /catalog/search` sxemasidagi kalitlar */
export interface SearchApiQuery {
  q: string;
  category?: string;
  onSale?: true;
  sort: SearchSort;
}

function read(input: SearchParamsInput, key: string): string | undefined {
  const value = input instanceof URLSearchParams ? (input.get(key) ?? undefined) : input[key];
  return Array.isArray(value) ? value[0] : value;
}

/**
 * So'rov matni: bo'sh joylar qisqartiriladi, boshqaruv belgilari (`%00` va h.k. — HTML'da yo'qolib, gidratatsiyani
 * buzadi) bo'sh joy bo'ladi, juda uzuni kesiladi (API baribir 200 belgidan keyinini qaramaydi; maydon ham 200 gacha
 * qabul qiladi). Emoji o'rtasidan kesilmaydi.
 */
export function cleanQuery(value: string | null | undefined): string {
  return clipQuery((value ?? '').replace(/[\s\p{Cc}]+/gu, ' ').trim()).trim();
}

/** URL → tanlov. Noto'g'ri qiymat jim tashlanadi (sahifa ochiladi, API 400 bermaydi) */
export function parseSearchParams(input: SearchParamsInput): { state: SearchState; page: number } {
  const category = read(input, 'category')?.trim().toLowerCase();
  const onSale = read(input, 'onSale');
  const sort = read(input, 'sort');
  const page = read(input, 'page');
  const state: SearchState = {
    q: cleanQuery(read(input, 'q')),
    sort: (SEARCH_SORTS as readonly string[]).includes(sort ?? '') ? (sort as SearchSort) : DEFAULT_SEARCH_SORT,
  };
  if (category && SLUG.test(category)) state.category = category;
  if (onSale === '1' || onSale === 'true') state.onSale = true;
  const pageNumber = page && /^\d{1,9}$/.test(page) ? Number(page) : 1;
  return { state, page: Math.min(Math.max(pageNumber, 1), SEARCH_MAX_PAGES) };
}

export const searchPath = (locale: Locale) => localePath(locale, '/search');

/**
 * Tanlov → havola (kalitlar doim bir xil tartibda). Standart saralash va 1-sahifa yozilmaydi.
 * `searchHref('uz', { q: 'futbolka' })` → `/uz/search?q=futbolka`
 */
export function searchHref(
  locale: Locale,
  state: Pick<SearchState, 'q'> & Partial<Omit<SearchState, 'q'>>,
  page = 1,
): string {
  const params = new URLSearchParams({ q: state.q });
  if (state.category) params.set('category', state.category);
  if (state.onSale) params.set('onSale', '1');
  if (state.sort && state.sort !== DEFAULT_SEARCH_SORT) params.set('sort', state.sort);
  if (page > 1) params.set('page', String(Math.min(page, SEARCH_MAX_PAGES)));
  return `${searchPath(locale)}?${params.toString()}`;
}

export function searchApiQuery(state: SearchState): SearchApiQuery {
  const query: SearchApiQuery = { q: state.q, sort: state.sort };
  if (state.category) query.category = state.category;
  if (state.onSale) query.onSale = true;
  return query;
}
