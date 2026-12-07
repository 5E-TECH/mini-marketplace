import type { Locale } from '@/i18n/config';
import type { MessageKey, Translate } from '@/i18n/translator';
import { productCountLabel } from '@/lib/catalog/format';
import { formatNumber, pluralForm, type PluralForm } from '@/lib/format';

/**
 * Aksiya muddatlari Toshkent vaqtida (UTC+5, yozgi vaqt yo'q) — server qayerda bo'lmasin, admin kiritgan
 * sana bilan bir xil. Intl ishlatilmaydi: oy nomlari lug'atda (`staticPage.months`), natija hamma muhitda bir xil.
 */
const TASHKENT_OFFSET_MS = 5 * 60 * 60 * 1000;

interface TashkentDate {
  day: number;
  month: number;
  year: number;
  time: string;
}

const pad2 = (value: number) => String(value).padStart(2, '0');

function tashkent(iso: string): TashkentDate | null {
  const epoch = Date.parse(iso);
  if (Number.isNaN(epoch)) return null;
  const date = new Date(epoch + TASHKENT_OFFSET_MS);
  return {
    day: date.getUTCDate(),
    month: date.getUTCMonth() + 1,
    year: date.getUTCFullYear(),
    time: `${pad2(date.getUTCHours())}:${pad2(date.getUTCMinutes())}`,
  };
}

const monthName = (month: number, t: Translate) => t(`staticPage.months.m${month}` as MessageKey);

const currentYear = (now: number) => new Date(now + TASHKENT_OFFSET_MS).getUTCFullYear();

/** «30-noyabr» / «30 ноября»; boshqa yil bo'lsa — yili bilan */
function dayMonth(date: TashkentDate, t: Translate, now: number): string {
  const key = date.year === currentYear(now) ? 'staticPage.date' : 'staticPage.dateWithYear';
  return t(key, { day: date.day, month: monthName(date.month, t), year: date.year });
}

/** Aksiya muddati: «1–30-noyabr» / «1–30 ноября»; turli oylarda — «25-noyabr – 5-dekabr» */
export function promotionPeriod(startsAt: string, endsAt: string, t: Translate, now: number = Date.now()): string {
  const from = tashkent(startsAt);
  const to = tashkent(endsAt);
  if (!from || !to) return '';
  if (from.month === to.month && from.year === to.year && from.year === currentYear(now)) {
    if (from.day === to.day) return dayMonth(to, t, now);
    return t('promotions.periodSameMonth', { from: from.day, to: to.day, month: monthName(to.month, t) });
  }
  return t('promotions.period', { from: dayMonth(from, t, now), to: dayMonth(to, t, now) });
}

/** Taymeri o'chirilgan aksiya: «30-noyabr, 23:59 gacha» / «до 30 ноября, 23:59» */
export function promotionUntil(endsAt: string, t: Translate, now: number = Date.now()): string {
  const to = tashkent(endsAt);
  return to ? t('promotions.until', { date: dayMonth(to, t, now), time: to.time }) : '';
}

/** «Tez orada»: «20-dekabrdan boshlanadi» / «Начнётся 20 декабря» */
export function promotionStarts(startsAt: string, t: Translate, now: number = Date.now()): string {
  const from = tashkent(startsAt);
  return from ? t('promotions.startsFrom', { date: dayMonth(from, t, now) }) : '';
}

/** Havoladagi aksiya hali boshlanmagan: «“Yangi yil” 20-dekabrdan boshlanadi. …» */
export function promotionScheduled(name: string, startsAt: string, t: Translate, now: number = Date.now()): string {
  const from = tashkent(startsAt);
  return from ? t('promotions.scheduled', { name, date: dayMonth(from, t, now) }) : '';
}

const plural = (prefix: 'promotions.activeCount' | 'promotions.show'): Record<PluralForm, MessageKey> => ({
  one: `${prefix}.one`,
  few: `${prefix}.few`,
  many: `${prefix}.many`,
});
const ACTIVE_COUNT = plural('promotions.activeCount');
const SHOW = plural('promotions.show');

/** Sarlavha yonida: «2 ta faol aksiya · 27 ta mahsulot chegirmada» / «2 активные акции · 27 товаров со скидкой» */
export function promotionsSummary(promotions: number, products: number, locale: Locale, t: Translate): string {
  return t('promotions.summary', {
    promotions: t(ACTIVE_COUNT[pluralForm(locale, promotions)], { count: promotions }),
    products: productCountLabel(products, locale, t),
  });
}

/** Aksiya kartasidagi tugma: «21 ta mahsulotni koʻrish» / «Смотреть 21 товар» */
export function showProductsLabel(count: number, locale: Locale, t: Translate): string {
  return t(SHOW[pluralForm(locale, count)], { count: formatNumber(count) });
}
