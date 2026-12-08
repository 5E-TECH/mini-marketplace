import type { Metadata } from 'next';
import { DEFAULT_LOCALE, LOCALES, localePath, type Locale } from '@/i18n/config';
import { normalizeLanguages, type Languages } from './languages';

export type Alternates = NonNullable<Metadata['alternates']>;

/** Sahifaning kanonik tili: so'ralgan til bor bo'lsa — o'zi, aks holda asosiy (o'zbekcha) nusxa */
export function canonicalLocale(locale: Locale, languages: Languages = LOCALES): Locale {
  const list = normalizeLanguages(languages);
  if (list.includes(locale)) return locale;
  return list.includes(DEFAULT_LOCALE) ? DEFAULT_LOCALE : (list[0] ?? DEFAULT_LOCALE);
}

/**
 * Kanonik havola va hreflang (metadataBase bilan to'liq manzilga aylanadi).
 *
 * - Kanonik — shu tildagi nusxa; sahifa bu tilda yo'q bo'lsa (tarjimasiz) — asosiy tildagi nusxa.
 * - hreflang — faqat sahifa haqiqatan bor tillar, har biri o'z nusxasiga + `x-default` (asosiy til). To'plam
 *   hamma nusxada bir xil — uz ↔ ru bir-biriga ishora qiladi.
 * - So'rov parametrlari (filtr, saralash, sahifa, utm) hech qachon qo'shilmaydi: filtrli katalog kanonik bilan
 *   asosiy kategoriyaga ishora qiladi.
 *
 * @param path til prefiksisiz yo'l: `/`, `/catalog/kiyim`, `/product/paxta-futbolka`
 */
export function seoAlternates(locale: Locale, path = '/', languages: Languages = LOCALES): Alternates {
  const list = normalizeLanguages(languages);
  const hreflang: Record<string, string> = {};
  for (const item of list) hreflang[item] = localePath(item, path);
  hreflang['x-default'] = localePath(canonicalLocale(DEFAULT_LOCALE, list), path);
  return { canonical: localePath(canonicalLocale(locale, list), path), languages: hreflang };
}
