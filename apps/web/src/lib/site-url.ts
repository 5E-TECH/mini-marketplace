import type { Metadata } from 'next';
import type { Locale } from '@/i18n/config';
import { seoAlternates } from '@/lib/seo/alternates';

/** Saytning ochiq manzili (kanonik havola, hreflang, OG uchun). */
export function siteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000').replace(/\/+$/, '');
}

/**
 * Kanonik havola va hreflang: sahifa har ikki tilda ham bor.
 *
 * @deprecated Sahifalar `lib/seo` dagi `pageMetadata` (yoki `seoAlternates`) ni ishlatadi — u tarjimasiz sahifa
 * va o'chirilgan rus tilini ham hisobga oladi. Bu nom eski import'lar buzilmasligi uchun qoldirilgan.
 * @param path til prefiksisiz yo'l, masalan `/catalog/kiyim`
 */
export function localeAlternates(locale: Locale, path = '/'): NonNullable<Metadata['alternates']> {
  return seoAlternates(locale, path);
}
