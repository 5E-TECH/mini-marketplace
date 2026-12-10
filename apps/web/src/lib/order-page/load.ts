import { cache } from 'react';
import type { Locale } from '@/i18n/config';
import { ApiError, apiFetch } from '@/lib/api/client';
import { clientIpHeaders } from '@/lib/api/client-ip';
import { getThankYouFor, type ThankYou } from '@/lib/api/orders';
import type { OrderPageData } from '@/lib/api/types';

/**
 * Buyurtma sahifasi ma'lumoti: mahsulot, holat (sotuvda / tugagan / sotuvdan olingan), afzalliklar, savol-javob,
 * aloqa va huquqiy sahifalar — bitta so'rov. Eski slug: API 301 beradi, `fetch` yangisiga o'tadi (javobdagi
 * `product.slug` farq qiladi — sahifa yo'naltiradi). Hech qachon bo'lmagan yoki noto'g'ri slug — `null` (404).
 * API ishlamasa — xato (xato sahifasi). `no-store` + `cache`: metadata va sahifa bitta so'rovda bir marta oladi.
 */
export const getOrderPage = cache(async (locale: Locale, slug: string): Promise<OrderPageData | null> => {
  try {
    return await apiFetch<OrderPageData>(`/catalog/order-page/${encodeURIComponent(slug)}`, {
      locale,
      cache: 'no-store',
      headers: await clientIpHeaders(),
    });
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) return null;
    throw error;
  }
});

/**
 * Rahmat sahifasi: bitta so'rovda bir marta (API birinchi chaqiruvda Purchase belgisini qo'yadi — ikkinchi chaqiruv
 * `alreadySent: true` qaytarib, Pixel hodisasini yo'qotardi).
 */
export const getOrderThankYou = cache(async (token: string): Promise<ThankYou | null> => {
  try {
    return await getThankYouFor(token, await clientIpHeaders());
  } catch (error) {
    // Yo'q, eskirgan yoki noto'g'ri token — buyurtma sahifasiga; API ishlamasa — xato sahifasi
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) return null;
    throw error;
  }
});
