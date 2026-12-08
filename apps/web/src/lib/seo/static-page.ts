import { LOCALES, type Locale } from '@/i18n/config';
import { getSitePage } from '@/lib/api/site';
import type { SitePage } from '@/lib/api/types';
import { intersectLanguages, siteLanguages } from './languages';

/**
 * Statik sahifa qaysi tillarda bor: ruscha matn kiritilmagan bo'lsa API rus tilidagi so'rovga o'zbekchasini
 * `fallback: true` bilan qaytaradi — sahifa faqat `uz` da (`/ru/page/…` kanonik bilan `/uz/page/…` ga).
 * O'zbekcha sahifada ruscha nusxa so'raladi (React `cache` — sahifa bilan bitta so'rov). Olinmasa — ikkala til.
 */
export async function staticPageLanguages(page: Pick<SitePage, 'slug' | 'fallback'>, locale: Locale) {
  const ruFallback =
    locale === 'ru' ? page.fallback : ((await getSitePage('ru', page.slug).catch(() => null))?.fallback ?? false);
  return intersectLanguages(ruFallback ? ['uz'] : LOCALES, await siteLanguages(locale));
}
