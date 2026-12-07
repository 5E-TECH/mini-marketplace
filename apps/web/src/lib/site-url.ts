import type { Metadata } from 'next';
import { LOCALES, DEFAULT_LOCALE, localePath, type Locale } from '@/i18n/config';

/** Saytning ochiq manzili (kanonik havola, hreflang, OG uchun). */
export function siteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000').replace(/\/+$/, '');
}

/**
 * Kanonik havola va hreflang: sahifa har ikki tilda ham bor.
 *
 * @param path til prefiksisiz yo'l, masalan `/catalog/kiyim`
 */
export function localeAlternates(locale: Locale, path = '/'): NonNullable<Metadata['alternates']> {
  const languages: Record<string, string> = {};
  for (const item of LOCALES) languages[item] = localePath(item, path);
  languages['x-default'] = localePath(DEFAULT_LOCALE, path);
  return { canonical: localePath(locale, path), languages };
}
