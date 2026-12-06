import { fromTashkentTime, toTashkentInput } from '../common/time.js';

/** Dashboard davrlari: bugun, so'nggi 7 va 30 kun (bugun ham ichida), Toshkent kunlari bo'yicha */
export const PERIODS = { today: 1, '7d': 7, '30d': 30 } as const;
export type PeriodKey = keyof typeof PERIODS;

/** Haftaning qisqa nomi (dizayndagi grafik): dushanba — «Du» */
const WEEKDAYS = ['Ya', 'Du', 'Se', 'Ch', 'Pa', 'Ju', 'Sh'];

/** UTC vaqt → Toshkent kuni `YYYY-MM-DD` */
export const tashkentDay = (date: Date): string => toTashkentInput(date).slice(0, 10);

/** Kunga n kun qo'shish (`YYYY-MM-DD`) */
export function addDays(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Toshkent kunining boshlanishi (UTC) */
export const dayStart = (day: string): Date => fromTashkentTime(`${day}T00:00`);

export const weekdayOf = (day: string): string => WEEKDAYS[new Date(`${day}T00:00:00Z`).getUTCDay()];

export interface PeriodRange {
  key: PeriodKey;
  days: number;
  /** Birinchi va oxirgi kun (Toshkent), ikkalasi ham ichida */
  from: string;
  to: string;
  /** [start, end) — buyurtmalar `created_at` bo'yicha */
  start: Date;
  end: Date;
  /** Xuddi shu uzunlikdagi oldingi davr (taqqoslash uchun) */
  previous: { from: string; to: string; start: Date; end: Date };
}

export function periodRange(key: PeriodKey, now = new Date()): PeriodRange {
  const days = PERIODS[key];
  const to = tashkentDay(now);
  const from = addDays(to, -(days - 1));
  const previousTo = addDays(from, -1);
  const previousFrom = addDays(previousTo, -(days - 1));
  return {
    key,
    days,
    from,
    to,
    start: dayStart(from),
    end: dayStart(addDays(to, 1)),
    previous: { from: previousFrom, to: previousTo, start: dayStart(previousFrom), end: dayStart(from) },
  };
}

/** Davrdagi hamma kunlar (grafikdagi bo'sh kunlar ham 0 bilan chiqishi uchun) */
export function daysOf(from: string, to: string): string[] {
  const out: string[] = [];
  for (let day = from; day <= to; day = addDays(day, 1)) out.push(day);
  return out;
}

/** Foiz, bir xona aniqlikda; maxraj 0 bo'lsa — null («—»), nolga bo'linish yo'q */
export function percent(part: number, whole: number): number | null {
  if (!whole) return null;
  return Math.round((part / whole) * 1000) / 10;
}
