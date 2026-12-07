import { cache } from 'react';
import type { Locale } from '@/i18n/config';
import { apiFetch } from './client';
import type { SiteConfig, SiteHome } from './types';

/**
 * Header/footer sozlamalari: bitta so'rov ichida bir marta olinadi (React `cache`).
 * Next fetch keshi ishlatilmaydi (`no-store`): u eskirgan yozuvni muddatidan qat'i nazar bir marta qaytaradi
 * (stale-while-revalidate) — admin telefonni o'zgartirgandan keyingi birinchi tashrif eski raqamni ko'rardi.
 * Sahifalar baribir har so'rovda render qilinadi. API javobni keshlamaydi (faqat Cache-Control beradi) — har
 * sahifa ochilishida /site/config, /catalog/categories va /catalog/promotions so'rovlari API ga boradi.
 */
export const getSiteConfig = cache((locale: Locale) =>
  apiFetch<SiteConfig>('/site/config', { locale, cache: 'no-store' }),
);

/**
 * Bosh sahifa: ko'rinadigan bloklar admin tartibida va faol bannerlar (muddati o'tganlari API'da chiqmaydi).
 * `no-store` — sabab yuqorida: banner yoki aksiya muddati o'tgach eski javob qaytmasin.
 */
export const getSiteHome = cache((locale: Locale) => apiFetch<SiteHome>('/site/home', { locale, cache: 'no-store' }));
