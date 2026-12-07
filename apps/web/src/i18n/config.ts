export const LOCALES = ['uz', 'ru'] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'uz';

/** Tanlangan til shu cookie'da eslab qolinadi (1 yil). */
export const LOCALE_COOKIE = 'NEXT_LOCALE';
export const LOCALE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

/** Proxy so'rovga qo'yadigan sarlavha: layout'siz sahifalar (global 404) ham tilni biladi. */
export const LOCALE_HEADER = 'x-nafis-locale';

/** Til tanlagichda ko'rinadigan nomlar — har biri o'z tilida. */
export const LOCALE_LABELS: Record<Locale, string> = {
  uz: 'Oʻzbekcha',
  ru: 'Русский',
};

/** Qisqa nomlar (desktop sarlavhadagi «UZ · RU»). */
export const LOCALE_SHORT: Record<Locale, string> = {
  uz: 'UZ',
  ru: 'RU',
};

export function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && (LOCALES as readonly string[]).includes(value);
}

/**
 * Shu sahifaning boshqa tildagi manzili: faqat birinchi bo'lak almashadi,
 * qolgan yo'l va so'rov parametrlari saqlanadi.
 *
 * @example switchLocalePath('/uz/catalog/kiyim', 'ru') // '/ru/catalog/kiyim'
 */
export function switchLocalePath(pathname: string, target: Locale): string {
  const parts = pathname.split('/');
  if (isLocale(parts[1])) parts[1] = target;
  else parts.splice(1, 0, target);
  const path = parts.join('/');
  return path.length > 1 && path.endsWith('/') ? path.slice(0, -1) : path;
}

/** Til prefiksi bilan yo'l: localePath('ru', '/catalog') → '/ru/catalog' */
export function localePath(locale: Locale, path = '/'): string {
  if (path === '/' || path === '') return `/${locale}`;
  return `/${locale}${path.startsWith('/') ? path : `/${path}`}`;
}
