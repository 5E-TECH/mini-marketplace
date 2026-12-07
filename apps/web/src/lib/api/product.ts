import { cache } from 'react';
import type { Locale } from '@/i18n/config';
import { ApiError, apiFetch } from './client';
import type { ProductCardData, ProductDetail } from './types';

/** O'xshash mahsulotlar soni (API: 1–20) */
export const SIMILAR_LIMIT = 8;

/**
 * Mahsulot sahifasi (FE-07). Eski slug bo'lsa API 301 beradi, `fetch` yangisiga o'zi o'tadi — javobdagi `slug`
 * so'ralganidan farq qilsa, sahifa yangi manzilga yo'naltiradi. Yashirilgan, qoralama yoki yo'q mahsulot,
 * shuningdek noto'g'ri slug (400) — `null` (sahifa 404 beradi). API ishlamasa — xato (xato sahifasi).
 *
 * `no-store` + React `cache`: metadata va sahifa bitta so'rovda bir marta oladi, admin o'zgarishi darhol ko'rinadi.
 */
export const getProduct = cache(async (locale: Locale, slug: string): Promise<ProductDetail | null> => {
  try {
    return await apiFetch<ProductDetail>(`/catalog/products/${encodeURIComponent(slug)}`, {
      locale,
      cache: 'no-store',
    });
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) return null;
    throw error;
  }
});

/** O'xshash mahsulotlar: shu kategoriyadan, o'zi va yashirilganlarsiz (API o'zi chiqarib tashlaydi) */
export const getSimilarProducts = cache(
  async (locale: Locale, slug: string): Promise<ProductCardData[]> =>
    (
      await apiFetch<{ items: ProductCardData[] }>(`/catalog/products/${encodeURIComponent(slug)}/similar`, {
        locale,
        query: { limit: SIMILAR_LIMIT },
        cache: 'no-store',
      })
    ).items,
);
