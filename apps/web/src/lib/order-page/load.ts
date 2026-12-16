import { headers } from 'next/headers';
import { cache } from 'react';
import type { Locale } from '@/i18n/config';
import { isMissingError } from '@/lib/api/client';
import { clientIpHeaders } from '@/lib/api/client-ip';
import { getThankYouFor, type ThankYou } from '@/lib/api/orders';
import type { OrderPageData } from '@/lib/api/types';
import { fetchOrderPage, ORDER_PAGE_HEADER, takeOrderPage } from './handoff';

/**
 * Buyurtma sahifasi ma'lumoti: mahsulot, holat (sotuvda / tugagan / sotuvdan olingan), afzalliklar, savol-javob,
 * aloqa va huquqiy sahifalar — bitta so'rov. Eski slug: API 301 beradi, `fetch` yangisiga o'tadi (javobdagi
 * `product.slug` farq qiladi — sahifa yo'naltiradi). Hech qachon bo'lmagan yoki noto'g'ri slug — `null` (404).
 * API ishlamasa — xato (sahifa xato ko'rinishini chizadi). `no-store` + `cache`: metadata va sahifa bitta so'rovda
 * bir marta oladi. Hujjat so'rovida javobni proxy allaqachon olgan (`handoff.ts`) — API ga qayta so'ralmaydi.
 */
export const getOrderPage = cache(async (locale: Locale, slug: string): Promise<OrderPageData | null> => {
  const outcome =
    takeOrderPage((await headers()).get(ORDER_PAGE_HEADER), locale, slug) ??
    (await fetchOrderPage(locale, slug, await clientIpHeaders()));
  if (outcome.kind === 'failed') throw outcome.error;
  return outcome.kind === 'found' ? outcome.data : null;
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
    if (isMissingError(error)) return null;
    throw error;
  }
});
