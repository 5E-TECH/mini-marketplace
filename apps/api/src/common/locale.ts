export const LOCALES = ['uz', 'ru'] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'uz';

export function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && (LOCALES as readonly string[]).includes(value);
}

function isBlank(value: unknown): boolean {
  return value === null || value === undefined || (typeof value === 'string' && value.trim() === '');
}

/**
 * Tanlangan tildagi qiymat. Ruscha matn kiritilmagan bo'lsa o'zbekchasi qaytadi
 * (masalan, `nameRu` bo'sh mahsulot rus saytida o'zbekcha nom bilan chiqadi).
 *
 * @example localized(product.nameUz, product.nameRu, 'ru')
 */
export function localized<T>(uz: T, ru: T | null | undefined, locale: Locale): T {
  return locale === 'ru' && !isBlank(ru) ? (ru as T) : uz;
}
