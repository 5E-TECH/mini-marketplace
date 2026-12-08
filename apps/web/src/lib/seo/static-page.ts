import { LOCALES, type Locale } from '@/i18n/config';
import { getSitePage, isPageSlug } from '@/lib/api/site';
import { intersectLanguages, siteLanguages } from './languages';
import { unlessMissing } from './probe-misses';

/**
 * Statik sahifa qaysi tillarda bor: ruscha matn kiritilmagan bo'lsa API rus tilidagi so'rovga o'zbekchasini
 * `fallback: true` bilan qaytaradi — sahifa faqat `uz` da (`/ru/page/…` kanonik bilan `/uz/page/…` ga).
 *
 * Faqat slug kerak: sahifa uni o'z so'rovi bilan bir vaqtda boshlaydi. Ruscha sahifada bu o'sha so'rovning o'zi
 * (React `cache`), o'zbekchada — parallel ikkinchi so'rov; yo'q sahifa 1 daqiqa eslab qolinadi (`unlessMissing`),
 * bot qayta kelganda ikkinchi so'rov ketmaydi. Olinmasa (yo'q sahifa, API xatosi) — ikkala til.
 */
export async function staticPageLanguages(slug: string, locale: Locale) {
  const [ru, site] = await Promise.all([
    isPageSlug(slug) ? unlessMissing(`ru:/site/pages/${slug}`, () => getSitePage('ru', slug)).catch(() => null) : null,
    siteLanguages(locale),
  ]);
  return intersectLanguages(ru?.fallback ? ['uz'] : LOCALES, site);
}
