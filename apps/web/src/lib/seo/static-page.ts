import { LOCALES, type Locale } from '@/i18n/config';
import { getSitePage, isPageSlug } from '@/lib/api/site';
import type { SitePage } from '@/lib/api/types';
import { intersectLanguages, siteLanguages } from './languages';
import { unlessMissing } from './probe-misses';

/**
 * Statik sahifa qaysi tillarda bor: ruscha matn kiritilmagan bo'lsa API rus tilidagi so'rovga o'zbekchasini
 * `fallback: true` bilan qaytaradi — sahifa faqat `uz` da (`/ru/page/…` kanonik bilan `/uz/page/…` ga).
 *
 * Faqat slug kerak: sahifa uni o'z so'rovi bilan bir vaqtda boshlaydi. Olinmasa (yo'q sahifa, API xatosi) — ikkala
 * til.
 */
export async function staticPageLanguages(slug: string, locale: Locale) {
  const [ru, site] = await Promise.all([ruPage(slug, locale), siteLanguages(locale)]);
  return intersectLanguages(ru?.fallback ? ['uz'] : LOCALES, site);
}

/**
 * Ruscha nusxa. Ruscha sahifada — sahifaning o'z so'rovi (React `cache`): qo'shimcha so'rov yo'q, eslab qolinmaydi —
 * endi nashr qilingan sahifada head (kanonik, hreflang) body bilan bir javobdan. O'zbekcha sahifada — parallel ikkinchi
 * so'rov; yo'q sahifa 1 daqiqa eslab qolinadi (`unlessMissing`), bot qayta kelganda ikkinchi so'rov ketmaydi.
 */
function ruPage(slug: string, locale: Locale): Promise<SitePage | null> {
  if (!isPageSlug(slug)) return Promise.resolve(null);
  const page =
    locale === 'ru' ? getSitePage('ru', slug) : unlessMissing(`ru:/site/pages/${slug}`, () => getSitePage('ru', slug));
  return page.catch(() => null);
}
