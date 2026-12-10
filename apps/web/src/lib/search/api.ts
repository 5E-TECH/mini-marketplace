import { cache } from 'react';
import type { Locale } from '@/i18n/config';
import { apiFetch } from '@/lib/api/client';
import type { ProductCardData } from '@/lib/api/types';
import type { SearchApiQuery } from './params';

/** `GET /catalog/search` (docs/search.md) */
export interface SearchResults {
  /** So'rov (bosh-oxiridagi bo'sh joysiz) */
  query: string;
  /** Filtrga mos hamma natijalar soni */
  total: number;
  page: number;
  pageSize: number;
  /** Aniq mos yo'q — xato yozilgan so'zga yaqinlari ko'rsatildi */
  fuzzy: boolean;
  items: ProductCardData[];
  /** Tablar: filtrsiz natijalar ichida kategoriyalar (ko'pi tepada) va aksiyadagilar soni */
  facets: { categories: { slug: string; name: string; count: number }[]; onSale: number };
  /** Hech narsa topilmasa — mashhur so'rovlar (aks holda null) */
  popularQueries: string[] | null;
}

export interface SuggestCategory {
  slug: string;
  name: string;
  /** Ota kategoriya nomi («Kiyim ›»); asosiy kategoriya bo'lsa — null */
  parent: string | null;
  productCount: number;
}

export type SuggestProduct = ProductCardData & { sku: string; thumbnailUrl: string | null };

/** `GET /catalog/search/suggest` — yozish paytidagi takliflar */
export interface SearchSuggestions {
  /** Javob qaysi so'rov uchun (`q.trim().slice(0, 200)`): eski javobni tashlab yuborish uchun */
  query: string;
  queries: string[];
  categories: SuggestCategory[];
  /** 6 tagacha */
  products: SuggestProduct[];
  /** «Barcha natijalar (N)» */
  total: number;
  fuzzy: boolean;
}

/** API bir so'rovda ko'pi bilan shuncha natija beradi (`pageSize` 1–60) */
export const SEARCH_API_PAGE_MAX = 60;

export type FetchSearchPage = (page: number, pageSize: number) => Promise<SearchResults>;

/** Serverda (sahifa) yoki brauzerda («Yana yuklash») `GET /catalog/search` */
export function searchFetcher(
  locale: Locale,
  query: SearchApiQuery,
  init: { signal?: AbortSignal } = {},
): FetchSearchPage {
  return (page, pageSize) =>
    apiFetch<SearchResults>('/catalog/search', {
      locale,
      // Faqat sxemadagi kalitlar: `q`, `category`, `onSale`, `sort`, `page`, `pageSize`
      query: { q: query.q, category: query.category, onSale: query.onSale, sort: query.sort, page, pageSize },
      cache: 'no-store',
      signal: init.signal,
    });
}

/**
 * Natijalardan `[offset, offset + limit)` oralig'i (katalogdagi `fetchRange` kabi). Oraliq bitta sahifaga to'g'ri
 * kelsa — bitta so'rov; aks holda 60 talik sahifalar: birinchisi jami sonni beradi, qolganlari parallel va faqat jami
 * sondan oshmaguncha (`page=19` → 4 ta so'rov). `first` — birinchi javob (son, tablar, mashhur so'rovlar).
 */
export async function loadSearchRange(
  fetchPage: FetchSearchPage,
  offset: number,
  limit: number,
): Promise<{ first: SearchResults; items: ProductCardData[] }> {
  if (limit <= SEARCH_API_PAGE_MAX && offset % limit === 0) {
    const first = await fetchPage(offset / limit + 1, limit);
    return { first, items: first.items };
  }
  const size = SEARCH_API_PAGE_MAX;
  const firstPage = Math.floor(offset / size) + 1;
  const lastPage = Math.floor((offset + limit - 1) / size) + 1;
  const first = await fetchPage(firstPage, size);
  const lastNeeded = Math.min(lastPage, Math.ceil(first.total / size));
  const rest = await Promise.all(
    Array.from({ length: Math.max(0, lastNeeded - firstPage) }, (_, index) => fetchPage(firstPage + index + 1, size)),
  );
  const start = offset - (firstPage - 1) * size;
  return { first, items: [first, ...rest].flatMap((list) => list.items).slice(start, start + limit) };
}

/** Brauzerdan: yozish paytidagi takliflar. API javobi 60 s keshlanadi (`Cache-Control`) — brauzer o'zi oladi */
export function fetchSuggestions(locale: Locale, q: string, signal?: AbortSignal): Promise<SearchSuggestions> {
  return apiFetch<SearchSuggestions>('/catalog/search/suggest', { locale, query: { q }, signal, timeoutMs: 5000 });
}

/** Mashhur so'rovlar (bo'sh qidiruv sahifasi). Olinmasa — bo'sh ro'yxat, sahifa baribir ochiladi */
export const getPopularQueries = cache(async (locale: Locale): Promise<string[]> => {
  try {
    const { items } = await apiFetch<{ items: string[] }>('/catalog/search/popular', {
      locale,
      query: { limit: 8 },
      next: { revalidate: 60 },
    });
    return items;
  } catch (error) {
    console.error('[search] Mashhur soʻrovlar olinmadi:', error);
    return [];
  }
});
