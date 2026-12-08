/** Dashboard uchun o'zbekcha raqam va sana ko'rinishlari (Toshkent vaqti — API kunlari ham shu bo'yicha). */

const NBSP = ' ';
export const TIME_ZONE = 'Asia/Tashkent';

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
const WEEKDAYS = ['yakshanba', 'dushanba', 'seshanba', 'chorshanba', 'payshanba', 'juma', 'shanba'];

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** 8420000 → «8 420 000» (bo'linmaydigan bo'shliq bilan — raqam ikki qatorga bo'linmaydi) */
export function formatNumber(value: number): string {
  const rounded = Math.round(Number.isFinite(value) ? value : 0);
  const digits = String(Math.abs(rounded)).replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
  return rounded < 0 ? `−${digits}` : digits;
}

export const formatMoney = (value: number) => `${formatNumber(value)}${NBSP}soʻm`;

/** 3.7 → «3,7%», 15 → «15%», null → «—» */
export function formatPercent(rate: number | null): string {
  if (rate === null || !Number.isFinite(rate)) return '—';
  const text = Number.isInteger(rate) ? String(rate) : rate.toFixed(1).replace('.', ',');
  return `${text}%`;
}

const dayFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
const timeFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** Toshkent kuni `YYYY-MM-DD` */
export const tashkentDay = (date: Date): string => dayFormat.format(date);
/** Toshkent vaqti «09:05» */
export const tashkentTime = (date: Date): string => timeFormat.format(date);
/** Toshkentda hozir soat nechi (0–23) */
export const tashkentHour = (date: Date): number => Number(tashkentTime(date).slice(0, 2));

function parseDay(day: string): Date {
  return new Date(`${day}T00:00:00Z`);
}

export function addDays(day: string, days: number): string {
  const date = parseDay(day);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** «2026-12-06» → «6-dekabr» */
export function dayMonth(day: string): string {
  const date = parseDay(day);
  return `${date.getUTCDate()}-${MONTHS[date.getUTCMonth()] ?? ''}`;
}

/** «2026-12-06» → «yakshanba» */
export const weekdayName = (day: string): string => WEEKDAYS[parseDay(day).getUTCDay()] ?? '';

/** «Bugun, 8-dekabr», «Kecha, 7-dekabr», «Yakshanba, 6-dekabr» */
export function fullDayLabel(day: string, today: string): string {
  if (day === today) return `Bugun, ${dayMonth(day)}`;
  if (day === addDays(today, -1)) return `Kecha, ${dayMonth(day)}`;
  return `${capitalize(weekdayName(day))}, ${dayMonth(day)}`;
}

/** Soat oralig'i: «14» → «14:00–15:00» */
export function hourRange(hour: string): string {
  const start = Number(hour);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(start)}:00–${pad((start + 1) % 24)}:00`;
}

/**
 * Buyurtma vaqti ro'yxatda: bugun — «12:04», kecha — «Kecha», undan oldin — «3-dekabr».
 * `today` — Toshkent kuni (`YYYY-MM-DD`).
 */
export function orderTime(iso: string, today: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const day = tashkentDay(date);
  if (day === today) return tashkentTime(date);
  if (day === addDays(today, -1)) return 'Kecha';
  return dayMonth(day);
}

/** «Eng eskisi — bugun 10:15 dan beri» uchun: «bugun 10:15», «kecha 18:20», «3-dekabr 09:00» */
export function sinceLabel(iso: string, today: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const day = tashkentDay(date);
  const time = tashkentTime(date);
  if (day === today) return `bugun ${time}`;
  if (day === addDays(today, -1)) return `kecha ${time}`;
  return `${dayMonth(day)} ${time}`;
}

/** «Dilnoza Rahimova» → «Dilnoza R.» (maketdagidek qisqa; to'liq ismi buyurtma sahifasida) */
export function shortName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length < 2) return fullName.trim();
  const [first, second] = parts;
  return `${first} ${(second ?? '').charAt(0).toUpperCase()}.`;
}

/** Toshkent — UTC+5, yozgi vaqt yo'q */
const TASHKENT_OFFSET_MS = 5 * 3_600_000;
const DAY_MS = 86_400_000;

/** Keyingi Toshkent yarim tunigacha qolgan vaqt, ms (`now` — `Date.now()`) */
export const msUntilTashkentMidnight = (now: number) =>
  DAY_MS - ((((now + TASHKENT_OFFSET_MS) % DAY_MS) + DAY_MS) % DAY_MS);
