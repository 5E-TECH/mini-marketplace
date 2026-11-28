/**
 * Vaqt bazada UTC da (`timestamptz`) saqlanadi, admin va mijoz esa Toshkent vaqtini ko'radi.
 * Toshkentda yozgi vaqt yo'q (1992 dan beri UTC+5), shuning uchun siljish doimiy.
 */
export const TASHKENT_TIME_ZONE = 'Asia/Tashkent';
const TASHKENT_OFFSET = '+05:00';

const LOCAL_DATE_TIME = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/;

const partsFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: TASHKENT_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

interface LocalParts {
  year: string;
  month: string;
  day: string;
  hour: string;
  minute: string;
  second: string;
}

function tashkentParts(date: Date): LocalParts {
  const parts = Object.fromEntries(partsFormatter.formatToParts(date).map((part) => [part.type, part.value]));
  return {
    year: parts.year,
    month: parts.month,
    day: parts.day,
    hour: parts.hour,
    minute: parts.minute,
    second: parts.second,
  };
}

/**
 * Toshkent vaqtidagi sana-vaqtni UTC `Date` ga aylantiradi.
 *
 * @example fromTashkentTime('2026-12-31T23:59') // 2026-12-31T18:59:00.000Z
 */
export function fromTashkentTime(local: string): Date {
  const match = LOCAL_DATE_TIME.exec(local.trim());
  if (!match) {
    throw new RangeError(`Sana-vaqt formati noto'g'ri: «${local}». Kutilgan ko'rinish: YYYY-MM-DDTHH:mm`);
  }
  const [, year, month, day, hour, minute, second = '00'] = match;
  const date = new Date(`${year}-${month}-${day}T${hour}:${minute}:${second}${TASHKENT_OFFSET}`);

  // JS 30-fevralni jimgina 2-martga aylantiradi — bunday sanani rad etamiz
  const back = Number.isNaN(date.getTime()) ? undefined : tashkentParts(date);
  if (!back || back.year !== year || back.month !== month || back.day !== day || back.hour !== hour || back.minute !== minute) {
    throw new RangeError(`Bunday sana-vaqt yo'q: «${local}»`);
  }
  return date;
}

/** UTC `Date` → Toshkent vaqtidagi `YYYY-MM-DDTHH:mm` (admin formalaridagi qiymat). */
export function toTashkentInput(date: Date): string {
  const p = tashkentParts(date);
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

/** UTC `Date` → «31.12.2026 23:59» (Toshkent vaqti). `time: false` bo'lsa faqat sana. */
export function formatTashkent(date: Date, options: { time?: boolean } = {}): string {
  const p = tashkentParts(date);
  const day = `${p.day}.${p.month}.${p.year}`;
  return options.time === false ? day : `${day} ${p.hour}:${p.minute}`;
}
