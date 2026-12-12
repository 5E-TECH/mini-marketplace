import { cache } from 'react';
import type { Locale } from '@/i18n/config';
import { apiFetch } from './client';
import type { SiteConfig, SiteHome, SitePage } from './types';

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
 * Mos yo'li yo'q manzil 404 i (`global-not-found.tsx`) qobig'i uchun kesh muddati, s. Har qanday noma'lum manzil
 * (bot tekshiruvlari: /wp-login.php, /.env) API ga bormasin — 404 da bir daqiqa eski telefon yoki menyu zararsiz.
 */
export const NOT_FOUND_REVALIDATE = 60;

/** `getSiteConfig` — 60 s keshdan (Next fetch keshi); faqat mos yo'li yo'q manzil 404 i uchun */
export const getCachedSiteConfig = cache((locale: Locale) =>
  apiFetch<SiteConfig>('/site/config', { locale, next: { revalidate: NOT_FOUND_REVALIDATE } }),
);

/**
 * Bosh sahifa: ko'rinadigan bloklar admin tartibida va faol bannerlar (muddati o'tganlari API'da chiqmaydi).
 * `no-store` — sabab yuqorida: banner yoki aksiya muddati o'tgach eski javob qaytmasin.
 */
export const getSiteHome = cache((locale: Locale) => apiFetch<SiteHome>('/site/home', { locale, cache: 'no-store' }));

/** Sahifa manzili (API dagi SLUG_PATTERN): kichik lotin harflari, raqam va «-» */
const PAGE_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const PAGE_SLUG_MAX = 200;

export function isPageSlug(slug: string): boolean {
  return slug.length <= PAGE_SLUG_MAX && PAGE_SLUG.test(slug);
}

/**
 * Statik sahifa (FE-11): faqat nashr etilgani, qoralama yoki yo'q — `ApiError` 404.
 * `generateMetadata` va sahifa bitta so'rov bilan ishlaydi (React `cache`), `no-store` — sabab yuqorida.
 */
export const getSitePage = cache((locale: Locale, slug: string) =>
  apiFetch<SitePage>(`/site/pages/${encodeURIComponent(slug)}`, { locale, cache: 'no-store' }),
);
