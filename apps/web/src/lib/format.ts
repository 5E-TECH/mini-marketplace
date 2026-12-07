import type { Locale } from '@/i18n/config';

/** Raqam guruhlari orasida bo'linmaydigan bo'sh joy: narx ikki qatorga bo'linib ketmaydi. */
const NBSP = ' ';

const CURRENCY: Record<Locale, string> = { uz: 'soʻm', ru: 'сум' };

/**
 * Butun sonni uch xonadan ajratadi: 1250000 → «1 250 000».
 * Brauzer va serverda bir xil natija (Intl ga bog'liq emas) — hydration farqi bo'lmaydi.
 */
export function formatNumber(value: number): string {
  const rounded = Math.round(value);
  const sign = rounded < 0 ? '-' : '';
  const digits = String(Math.abs(rounded));
  return sign + digits.replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
}

/** Narx so'mda: 1250000 → «1 250 000 soʻm» (uz), «1 250 000 сум» (ru). */
export function formatPrice(value: number, locale: Locale): string {
  return `${formatNumber(value)}${NBSP}${CURRENCY[locale]}`;
}

/** Chegirma belgisi: 20 → «−20%» (minus belgisi — tire emas). */
export function formatDiscount(percent: number): string {
  return `−${Math.round(percent)}%`;
}
