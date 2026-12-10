import type { BannerState } from '@/api/banners';

/**
 * Banner muddati Toshkent vaqtida (UTC+5, yozgi vaqt yo'q): API formadan «2026-12-31T23:59» oladi va beradi
 * (`startsAtLocal`/`endsAtLocal`). Brauzer boshqa mintaqada bo'lsa ham hisob Toshkent bo'yicha.
 */

const LOCAL_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;
const TASHKENT_OFFSET_MS = 5 * 3600_000;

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
] as const;

export const isLocalDateTime = (value: unknown): value is string =>
  typeof value === 'string' && LOCAL_PATTERN.test(value);

/** Toshkent vaqti → ms (noto'g'ri bo'lsa NaN) */
export function tashkentToMs(local: string): number {
  return isLocalDateTime(local) ? Date.parse(`${local}:00+05:00`) : Number.NaN;
}

/** Hozir Toshkentda: «2026-12-08T19:49» */
export function tashkentNow(now = Date.now()): string {
  return new Date(now + TASHKENT_OFFSET_MS).toISOString().slice(0, 16);
}

/** Banner holati (API `bannerState` bilan bir xil): tugash vaqtida endi ko'rinmaydi */
export function bannerStateOf(
  banner: { isActive: boolean; startsAt: string | null; endsAt: string | null },
  now = Date.now(),
): BannerState {
  if (!banner.isActive) return 'DISABLED';
  if (banner.startsAt && tashkentToMs(banner.startsAt) > now) return 'SCHEDULED';
  if (banner.endsAt && tashkentToMs(banner.endsAt) <= now) return 'ENDED';
  return 'ACTIVE';
}

function parts(local: string) {
  const match = LOCAL_PATTERN.exec(local);
  if (!match) return null;
  const [, year, month, day, hour, minute] = match;
  return { year: Number(year), month: Number(month), day: Number(day), time: `${hour}:${minute}` };
}

/** «1-dekabr 2026, 00:00» */
export function formatDateTime(local: string): string {
  const p = parts(local);
  return p ? `${p.day}-${MONTHS[p.month - 1]} ${p.year}, ${p.time}` : local;
}

/**
 * Ro'yxatdagi muddat (maket: «1–30-noyabr», «Muddatsiz»): bir oyda — «1–30-noyabr», boshqa oyda —
 * «28-noyabr – 5-dekabr»; yil joriy yildan farq qilsa — yil bilan. Faqat boshlanishi — «1-dekabrdan»,
 * faqat tugashi — «30-noyabrgacha».
 */
export function formatPeriod(startsAt: string | null, endsAt: string | null, now = Date.now()): string {
  const start = startsAt ? parts(startsAt) : null;
  const end = endsAt ? parts(endsAt) : null;
  const currentYear = Number(tashkentNow(now).slice(0, 4));
  const day = (p: NonNullable<ReturnType<typeof parts>>, withYear: boolean) =>
    `${p.day}-${MONTHS[p.month - 1]}${withYear ? ` ${p.year}` : ''}`;
  if (start && end) {
    const withYear = start.year !== end.year || start.year !== currentYear;
    if (start.year === end.year && start.month === end.month) {
      return start.day === end.day ? day(start, withYear) : `${start.day}–${day(end, withYear)}`;
    }
    return `${day(start, withYear)} – ${day(end, withYear)}`;
  }
  if (start) return `${day(start, start.year !== currentYear)}dan`;
  if (end) return `${day(end, end.year !== currentYear)}gacha`;
  return 'Muddatsiz';
}
