import { config } from '@/config';
import { sitePagePath } from '@/api/pages';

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
const ZONE = 'Asia/Tashkent';
const DAY_MS = 86_400_000;

/** Toshkent sanasi `YYYY-MM-DD` */
const tashkentDay = (date: Date) => date.toLocaleDateString('en-CA', { timeZone: ZONE });

/**
 * «Oxirgi oʻzgarish» (maket: «Bugun, 11:02», «12-noyabr, 14:20»): Toshkent vaqti. Kecha — «Kecha, …»,
 * boshqa yil — yil bilan («12-noyabr 2025, 14:20»).
 */
export function updatedLabel(iso: string, now: Date = new Date()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  const time = date.toLocaleTimeString('en-GB', { timeZone: ZONE, hour: '2-digit', minute: '2-digit' });
  const day = tashkentDay(date);
  if (day === tashkentDay(now)) return `Bugun, ${time}`;
  if (day === tashkentDay(new Date(now.getTime() - DAY_MS))) return `Kecha, ${time}`;
  const [year, month, dayOfMonth] = day.split('-').map(Number);
  const yearPart = day.slice(0, 4) === tashkentDay(now).slice(0, 4) ? '' : ` ${year}`;
  return `${dayOfMonth}-${MONTHS[(month ?? 1) - 1]}${yearPart}, ${time}`;
}

/** Saytdagi to'liq manzil (yangi oynada ochish uchun) */
export const sitePageUrl = (slug: string, lang: 'uz' | 'ru' = 'uz') => `${config.siteUrl}${sitePagePath(slug, lang)}`;

/** Ruscha matni yo'q sahifa ogohlantirishi (API `RU_MISSING` matni bilan bir xil) */
export const ruMissingMessage = (title: string) =>
  `«${title}» sahifasining ruscha matni yoʻq — rus tilidagi saytda oʻzbekcha matn chiqadi`;
