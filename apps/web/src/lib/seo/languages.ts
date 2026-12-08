import { DEFAULT_LOCALE, isLocale, LOCALES, type Locale } from '@/i18n/config';
import { getSiteConfig } from '@/lib/api/site';
import type { SiteConfig } from '@/lib/api/types';

/**
 * Sahifa qaysi tillarda bor (hreflang, kanonik, sitemap shu ro'yxatdan yasaladi).
 *
 * - Sayt matnlari (bosh sahifa, katalog, kategoriya, aksiyalar, savat) — ikkala tilda: interfeys tarjima qilingan.
 * - Admin kiritadigan kontent (mahsulot, statik sahifa) — ruscha matn kiritilmagan bo'lsa API o'zbekchasini
 *   qaytaradi. Bunday «tarjimasiz» sahifa faqat `uz` da bor: `/ru/…` nusxasi kanonik bilan `/uz/…` ga ishora
 *   qiladi, hreflang `ru` berilmaydi (o'zbekcha matnni «ruscha» deb ko'rsatmaslik uchun).
 * - Admin rus tilini butunlay o'chirsa (`site/config` → `languages.available: ['uz']`) — hamma joyda faqat `uz`.
 */
export type Languages = readonly Locale[];

/** Til ro'yxati LOCALES tartibida, takrorsiz; bo'sh bo'lsa — asosiy til */
export function normalizeLanguages(languages: readonly string[]): Locale[] {
  const list = LOCALES.filter((locale) => languages.includes(locale));
  return list.length ? list : [DEFAULT_LOCALE];
}

/** Ikkala ro'yxatda ham bor tillar */
export function intersectLanguages(a: Languages, b: Languages): Locale[] {
  return normalizeLanguages(a.filter((locale) => b.includes(locale)));
}

/** `site/config` dagi yoqilgan tillar. Sozlamalar kelmasa — hamma til (sahifa baribir ochiladi) */
export function configLanguages(config: Pick<SiteConfig, 'languages'> | null | undefined): Locale[] {
  const available = config?.languages?.available;
  if (!Array.isArray(available)) return [...LOCALES];
  return normalizeLanguages(available.filter(isLocale));
}

/**
 * Saytda yoqilgan tillar. `getSiteConfig` React `cache` bilan: layout bilan bitta so'rov.
 * API xatosi metadata'ni yiqitmaydi — sahifaning o'zi xato sahifasini ko'rsatadi.
 */
export async function siteLanguages(locale: Locale): Promise<Locale[]> {
  return configLanguages(await getSiteConfig(locale).catch(() => null));
}

/**
 * Mahsulot ruschaga tarjima qilinganmi: ruscha nom kiritilmagan bo'lsa API ruscha so'rovga o'zbekcha nomni
 * qaytaradi (`localized()` — maydon bo'yicha). Bir xil qoida sahifada ham, sitemap'da ham ishlatiladi —
 * sitemap'dagi har havola o'zining kanonik manzili bo'ladi.
 */
export function productLanguages(names: { uz: string; ru: string | null | undefined }): Locale[] {
  if (names.ru == null) return [...LOCALES];
  return names.ru.trim() === names.uz.trim() ? ['uz'] : [...LOCALES];
}
