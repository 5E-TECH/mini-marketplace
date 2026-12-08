/** Sozlamalar va jurnal uchun vaqt ko'rinishlari (Toshkent vaqti — API kunlari ham shu bo'yicha). */

const TIME_ZONE = 'Asia/Tashkent';
const NBSP = ' ';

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

const partsFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

interface TashkentParts {
  day: string;
  year: number;
  month: number;
  date: number;
  time: string;
}

function tashkentParts(value: Date): TashkentParts {
  const parts = Object.fromEntries(partsFormat.formatToParts(value).map((part) => [part.type, part.value]));
  return {
    day: `${parts.year}-${parts.month}-${parts.day}`,
    year: Number(parts.year),
    month: Number(parts.month),
    date: Number(parts.day),
    time: `${parts.hour}:${parts.minute}`,
  };
}

/** Toshkent kuni: «2026-12-08» */
export const tashkentDay = (value: Date) => tashkentParts(value).day;

/** «2026-12-08» dan n kun oldin/keyin */
export function shiftDay(day: string, days: number): string {
  const [year, month, date] = day.split('-').map(Number);
  const shifted = new Date(Date.UTC(year!, month! - 1, date! + days));
  return shifted.toISOString().slice(0, 10);
}

/**
 * Jurnal vaqti: «Bugun, 11:02», «Kecha, 16:20», «21-noyabr, 18:40», boshqa yil — «21-noyabr 2025, 18:40».
 */
export function logTime(iso: string, now: Date = new Date()): string {
  const at = tashkentParts(new Date(iso));
  const today = tashkentDay(now);
  if (at.day === today) return `Bugun, ${at.time}`;
  if (at.day === shiftDay(today, -1)) return `Kecha, ${at.time}`;
  const year = at.year === Number(today.slice(0, 4)) ? '' : ` ${at.year}`;
  return `${at.date}-${MONTHS[at.month - 1]}${year}, ${at.time}`;
}

/** To'liq sana va vaqt: «08.12.2026, 14:05» */
export function fullTime(iso: string): string {
  const at = tashkentParts(new Date(iso));
  return `${String(at.date).padStart(2, '0')}.${String(at.month).padStart(2, '0')}.${at.year}, ${at.time}`;
}

/** «hozirgina», «5 daqiqa oldin», «3 soat oldin», keyin — «Kecha, 16:20» kabi */
export function timeAgo(iso: string, now: Date = new Date()): string {
  const seconds = Math.max(0, Math.round((now.getTime() - new Date(iso).getTime()) / 1000));
  if (seconds < 60) return 'hozirgina';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}${NBSP}daqiqa oldin`;
  const hours = Math.floor(minutes / 60);
  if (hours < 12) return `${hours}${NBSP}soat oldin`;
  return logTime(iso, now);
}

/** «DD.MM.YYYY» ↔ «YYYY-MM-DD» (API kuni) */
export function dayLabel(day: string): string {
  const [year, month, date] = day.split('-');
  return `${date}.${month}.${year}`;
}

/** 41 → «41», 1240 → «1 240» */
export const formatCount = (value: number) => String(Math.trunc(value)).replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
