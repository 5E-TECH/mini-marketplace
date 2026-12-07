import type { Locale } from '@/i18n/config';
import type { MessageKey, Translate } from '@/i18n/translator';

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

const MINUTE_MS = 60_000;
const MINUTES_PER_DAY = 24 * 60;

/** Qolgan vaqt: kun, soat (0–23), daqiqa (0–59). */
export interface Countdown {
  days: number;
  hours: number;
  minutes: number;
}

/**
 * Qolgan millisekundlar → kun, soat, daqiqa. Soniya ko'rsatilmaydi: daqiqa yuqoriga yaxlitlanadi
 * (30 soniya qolsa — «00:01», ya'ni «0» faqat haqiqatan tugaganda). Tugagan bo'lsa — null.
 *
 * Qolgan vaqt `Date.parse(endsAt) - now` — ikkalasi ham UTC epoch, telefonning vaqt mintaqasiga bog'liq emas.
 */
export function countdownParts(remainingMs: number): Countdown | null {
  if (!(remainingMs > 0)) return null;
  const total = Math.ceil(remainingMs / MINUTE_MS);
  return {
    days: Math.floor(total / MINUTES_PER_DAY),
    hours: Math.floor((total % MINUTES_PER_DAY) / 60),
    minutes: total % 60,
  };
}

export type PluralForm = 'one' | 'few' | 'many';

/**
 * Son shakli (butun son uchun): ruschada 1 день · 2 дня · 5 дней · 11 дней · 21 день · 22 дня.
 * O'zbekchada so'z o'zgarmaydi. Intl ishlatilmaydi — server va brauzerda bir xil natija.
 */
export function pluralForm(locale: Locale, count: number): PluralForm {
  const n = Math.abs(Math.trunc(count));
  if (locale !== 'ru') return n === 1 ? 'one' : 'many';
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return 'one';
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 'few';
  return 'many';
}

const TIMER_WITH_DAYS = {
  one: 'home.timer.withDays.one',
  few: 'home.timer.withDays.few',
  many: 'home.timer.withDays.many',
} as const satisfies Record<PluralForm, MessageKey>;

const TIMER_UNITS = {
  days: { one: 'home.timer.day.one', few: 'home.timer.day.few', many: 'home.timer.day.many' },
  hours: { one: 'home.timer.hour.one', few: 'home.timer.hour.few', many: 'home.timer.hour.many' },
  minutes: { one: 'home.timer.minute.one', few: 'home.timer.minute.few', many: 'home.timer.minute.many' },
} as const satisfies Record<keyof Countdown, Record<PluralForm, MessageKey>>;

const pad2 = (value: number) => String(value).padStart(2, '0');

/**
 * Aksiya taymeri matni: «Tugashiga 2 kun 14:32 qoldi» / «До конца акции: 2 дня 14:32»;
 * bir kundan kam qolsa — «Tugashiga 14:32 qoldi». Tugagan bo'lsa — bo'sh satr.
 */
export function formatCountdown(remainingMs: number, locale: Locale, t: Translate): string {
  const parts = countdownParts(remainingMs);
  if (!parts) return '';
  const time = `${pad2(parts.hours)}:${pad2(parts.minutes)}`;
  if (!parts.days) return t('home.timer.short', { time });
  return t(TIMER_WITH_DAYS[pluralForm(locale, parts.days)], { days: parts.days, time });
}

/**
 * Taymerning ekran o'quvchi uchun nomi, so'z bilan (nol qismlar tushiriladi):
 * «Aksiya tugashiga 2 kun 14 soat 32 daqiqa qoldi» / «До конца акции: 2 дня 14 часов 32 минуты».
 */
export function countdownLabel(remainingMs: number, locale: Locale, t: Translate): string {
  const parts = countdownParts(remainingMs);
  if (!parts) return '';
  const words = (Object.keys(TIMER_UNITS) as (keyof Countdown)[])
    .filter((unit) => parts[unit] > 0)
    .map((unit) => t(TIMER_UNITS[unit][pluralForm(locale, parts[unit])], { count: parts[unit] }));
  return t('home.timer.label', { parts: words.join(' ') });
}
