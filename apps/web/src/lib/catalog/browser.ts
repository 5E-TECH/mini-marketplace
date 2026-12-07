import type { Locale } from '@/i18n/config';
import { apiFetch } from '@/lib/api/client';
import type { ProductList } from '@/lib/api/types';
import type { FetchProductList } from './load';
import { pickCatalogQuery } from './params';

/**
 * Brauzerdan `GET /catalog/products` («Yana yuklash», filtr oynasidagi son). API ga `NEXT_PUBLIC_API_URL`
 * orqali to'g'ridan-to'g'ri boradi (sayt manzili API ning CORS ro'yxatida bo'lishi kerak).
 * Internet uzilsa yoki API javob bermasa — `ApiError` (`isUnavailable`).
 */
export function browserFetchList(locale: Locale, signal?: AbortSignal): FetchProductList {
  return (query) =>
    apiFetch<ProductList>('/catalog/products', {
      locale,
      query: { ...pickCatalogQuery(query) },
      cache: 'no-store',
      signal,
    });
}
