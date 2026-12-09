import type { DiscountType, PromotionScope, PromotionStatus, Rounding } from '@/api/promotions';
import { formatMoney, formatNumber } from '@/sections/products/format';

/**
 * Aksiya vaqtlari Toshkent vaqtida (API: «2026-12-31T23:59»). Toshkentda yozgi vaqt yo'q (1992 dan beri UTC+5) —
 * siljish doimiy, shuning uchun hisob brauzerning soat mintaqasiga bog'liq emas.
 */
export const TASHKENT_OFFSET_MS = 5 * 60 * 60 * 1000;
const LOCAL = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

const MONTHS = [
  'yanvar',
  'fevral',
  'mart',
  'aprel',
  'may',
  'iyun',
  'iyul',
  'avgust',
  'sentabr',
  'oktabr',
  'noyabr',
  'dekabr',
];

/** Hozir Toshkentda: «2026-12-08T14:05» (daqiqagacha) */
export function tashkentNow(now: number = Date.now()): string {
  return new Date(now + TASHKENT_OFFSET_MS).toISOString().slice(0, 16);
}

/** Toshkent vaqti → UTC millisekund. Noto'g'ri yoki mavjud bo'lmagan sana (30-fevral) — `NaN` */
export function tashkentToMs(local: string): number {
  const match = LOCAL.exec(local);
  if (!match) return Number.NaN;
  const ms = Date.parse(`${local}:00Z`) - TASHKENT_OFFSET_MS;
  // JS 30-fevralni 2-martga aylantiradi (yoki NaN beradi) — qaytarib tekshiramiz
  return Number.isFinite(ms) && tashkentNow(ms) === local ? ms : Number.NaN;
}

export const isTashkentTime = (local: string | null | undefined): local is string =>
  typeof local === 'string' && Number.isFinite(tashkentToMs(local));

interface Parts {
  year: number;
  month: number;
  day: number;
  time: string;
}

function parts(local: string): Parts {
  const [, year, month, day, hour, minute] = LOCAL.exec(local) ?? [];
  return { year: Number(year), month: Number(month), day: Number(day), time: `${hour}:${minute}` };
}

const dayMonth = (p: Parts) => `${p.day}-${MONTHS[p.month - 1]}`;

/** «27-noyabr 2026, 00:00» */
export function formatDateTime(local: string): string {
  const p = parts(local);
  return `${dayMonth(p)} ${p.year}, ${p.time}`;
}

/**
 * Ro'yxatdagi muddat (maket: «1–30-noyabr», «18–30-noyabr»). Oylar har xil — «27-noyabr – 5-dekabr».
 * Yil joriy yildan boshqa bo'lsa yoki muddat yil oxiridan o'tsa — yil bilan.
 */
export function formatPeriod(startLocal: string, endLocal: string, now: number = Date.now()): string {
  if (!isTashkentTime(startLocal) || !isTashkentTime(endLocal)) return '';
  const start = parts(startLocal);
  const end = parts(endLocal);
  const thisYear = parts(tashkentNow(now)).year;
  if (start.year !== end.year) {
    return `${dayMonth(start)} ${start.year} – ${dayMonth(end)} ${end.year}`;
  }
  const year = end.year === thisYear ? '' : ` ${end.year}`;
  if (start.month === end.month) {
    return start.day === end.day ? `${dayMonth(end)}${year}` : `${start.day}–${dayMonth(end)}${year}`;
  }
  return `${dayMonth(start)} – ${dayMonth(end)}${year}`;
}

/** «20-dekabr» (joriy yilda) yoki «20-dekabr 2027» */
export function formatDay(local: string, now: number = Date.now()): string {
  const p = parts(local);
  return p.year === parts(tashkentNow(now)).year ? dayMonth(p) : `${dayMonth(p)} ${p.year}`;
}

/** Qolgan vaqt: «2 kun 14 soat», «5 soat 20 daqiqa», «12 daqiqa», «1 daqiqadan kam» */
export function formatDuration(ms: number): string {
  const minutes = Math.floor(Math.max(0, ms) / 60_000);
  const days = Math.floor(minutes / 1_440);
  const hours = Math.floor((minutes % 1_440) / 60);
  const mins = minutes % 60;
  if (days > 0) return hours ? `${days} kun ${hours} soat` : `${days} kun`;
  if (hours > 0) return mins ? `${hours} soat ${mins} daqiqa` : `${hours} soat`;
  return mins > 0 ? `${mins} daqiqa` : '1 daqiqadan kam';
}

/** Taymer bo'laklari (saytdagi kabi): kun, soat, daqiqa, soniya */
export function timerParts(ms: number): { days: number; hours: number; minutes: number; seconds: number } {
  const total = Math.floor(Math.max(0, ms) / 1_000);
  return {
    days: Math.floor(total / 86_400),
    hours: Math.floor((total % 86_400) / 3_600),
    minutes: Math.floor((total % 3_600) / 60),
    seconds: total % 60,
  };
}

export const STATUS_LABEL: Record<PromotionStatus, string> = {
  ACTIVE: 'Faol',
  SCHEDULED: 'Rejalashtirilgan',
  ENDED: 'Tugagan',
  DISABLED: 'Oʻchirilgan',
};

export const TYPE_LABEL: Record<DiscountType, string> = {
  PERCENT: 'Foiz',
  AMOUNT: 'Qatʼiy summa',
  FIXED_PRICE: 'Yangi narx',
};

/** Formadagi qiymat maydoni nomi (maket: «Chegirma, %») */
export const VALUE_LABEL: Record<DiscountType, string> = {
  PERCENT: 'Chegirma, %',
  AMOUNT: 'Chegirma, soʻm',
  FIXED_PRICE: 'Yangi narx, soʻm',
};

export const ROUNDING_OPTIONS: { value: Rounding; label: string }[] = [
  { value: 1_000, label: '1 000 soʻmgacha' },
  { value: 1, label: 'Yaxlitlamaslik' },
  { value: 10_000, label: '10 000 soʻmgacha' },
];

export const SCOPE_LABEL: Record<PromotionScope, string> = {
  PRODUCTS: 'Tanlangan mahsulotlar',
  CATEGORIES: 'Kategoriyalar',
  ALL: 'Barcha mahsulotlar',
};

export const SCOPE_HINT: Record<PromotionScope, string> = {
  PRODUCTS: 'Roʻyxatdan tanlaysiz',
  CATEGORIES: 'Kategoriyadagi hammasi',
  ALL: 'Butun doʻkon',
};

/** Aksiya belgisi — API `promotionBadge` bilan bir xil, o'zbekcha «ʻ» bilan: «−20%», «−25 000 soʻm», «Maxsus narx» */
export function discountBadge(type: DiscountType, value: number): string {
  if (type === 'PERCENT') return `−${value}%`;
  if (type === 'AMOUNT') return `−${formatMoney(value)}`;
  return 'Maxsus narx';
}

/**
 * Chegirmali narx — API `salePriceFor` (apps/api/src/promotions/discount.ts) bilan bir xil: eng yaqin songacha
 * yaxlitlanadi (239 000 × 0.8 = 191 200 → 191 000). Chegirma tushmasa — `null`.
 */
export function salePriceFor(price: number, type: DiscountType, value: number, rounding: number): number | null {
  if (price <= 0) return null;
  const raw = type === 'PERCENT' ? (price * (100 - value)) / 100 : type === 'AMOUNT' ? price - value : value;
  const rounded = rounding > 1 ? Math.round(raw / rounding) * rounding : Math.round(raw);
  return rounded > 0 && rounded < price ? rounded : null;
}

/** «5 ta mahsulot» */
export const productsCount = (count: number) => `${formatNumber(count)} ta mahsulot`;

export { formatMoney, formatNumber };
