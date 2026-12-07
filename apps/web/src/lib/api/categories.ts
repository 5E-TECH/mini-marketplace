import { cache } from 'react';
import type { Locale } from '@/i18n/config';
import { apiFetch } from './client';
import type { CategoryPage } from './types';

/**
 * Katalogdagi kategoriya (FE-04): nom, non ushoqlari, bolalari. Yashirilgan yoki yo'q — 404 (`ApiError`).
 * Eski slug: API 301 qaytaradi, `fetch` yangi manzilga o'tadi — javobdagi `slug` so'ralganidan farq qiladi
 * (sahifa yangi manzilga doimiy yo'naltiradi). `no-store` — sabab `getSiteConfig` izohida (site.ts).
 */
export const getCategory = cache((locale: Locale, slug: string) =>
  apiFetch<CategoryPage>(`/catalog/categories/${encodeURIComponent(slug)}`, { locale, cache: 'no-store' }),
);
