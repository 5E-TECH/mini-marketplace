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

/** Admin har til uchun kiritadigan mahsulot matnlari (`GET /catalog/products/:slug`) */
export interface ProductTexts {
  name: string;
  shortDescription?: string | null;
  /** Muharrir hujjati (EditorDoc) */
  description?: unknown;
}

const plain = (text: string | null | undefined) => (text ?? '').trim();

/**
 * Ikki tildagi nom bir xilmi (bo'shliqlarsiz). Sitemap faqat shu bilan ishlaydi (ro'yxatda tavsif yo'q): nomi bir xil
 * mahsulot sitemap'da faqat `uz` — sahifa (`productLanguages`) uni tavsifi ruscha bo'lsa ikkala tilda beradi.
 */
export function sameProductName(uz: string, ru: string): boolean {
  return plain(uz) === plain(ru);
}

/**
 * Mahsulot ruschaga tarjima qilinganmi. API ruscha maydon kiritilmagan bo'lsa o'zbekchasini qaytaradi
 * (`localized()` — maydon bo'yicha), «bo'sh qoldirilgan» va «ataylab bir xil yozilgan» ni ajratib bo'lmaydi.
 * Shuning uchun nom, qisqa tavsif va tavsif — uchalasi ham o'zbekchasi bilan bir xil bo'lsagina «tarjimasiz»
 * (faqat `uz`). Brend yoki model nomi ikki tilda bir xil, lekin tavsifi ruscha mahsulot — ikkala tilda.
 * Ruscha matn bilinmasa (`null`) — ikkala til (noto'g'ri kanonik berilmaydi).
 *
 * Sahifada (mahsulot va buyurtma sahifasining kanonik, hreflang, schema.org manzili). Sitemap mahsulot boshiga to'liq
 * so'rov yubormaslik uchun faqat nomni solishtiradi (`sameProductName`): nomi bir xil, tavsifi ruscha mahsulotning
 * `/ru/…` sahifasi sitemap'da yo'q, lekin u o'z kanonigi bilan va `/uz/…` dagi hreflang orqali topiladi. Sitemap'dagi
 * har havola baribir o'z kanonik manzili (faqat `uz` deb topilgani — `/uz/…`).
 */
export function productLanguages(texts: { uz: ProductTexts; ru: ProductTexts | null | undefined }): Locale[] {
  const { uz, ru } = texts;
  if (ru == null) return [...LOCALES];
  const untranslated =
    sameProductName(uz.name, ru.name) &&
    plain(uz.shortDescription) === plain(ru.shortDescription) &&
    JSON.stringify(uz.description ?? null) === JSON.stringify(ru.description ?? null);
  return untranslated ? ['uz'] : [...LOCALES];
}
