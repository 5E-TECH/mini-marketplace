import type { Locale } from '@/i18n/config';
import type { MessageKey, Translate } from '@/i18n/translator';
import type { DeliveryPrices } from './api/types';

/** Do'kon Toshkentda: sana shu vaqt bo'yicha (UTC+5, yozgi vaqt yo'q) — server qayerda bo'lmasin bir xil */
const TASHKENT_OFFSET_MS = 5 * 60 * 60 * 1000;

function tashkentDate(epoch: number) {
  const date = new Date(epoch + TASHKENT_OFFSET_MS);
  return { day: date.getUTCDate(), month: date.getUTCMonth() + 1, year: date.getUTCFullYear() };
}

/**
 * «Oxirgi yangilanish» sanasi: «3-noyabr» / «3 ноября», boshqa yil bo'lsa yili bilan.
 * Intl ishlatilmaydi — oy nomlari lug'atda, natija hamma muhitda bir xil.
 */
export function formatPageDate(iso: string, t: Translate, now: number = Date.now()): string | null {
  const epoch = Date.parse(iso);
  if (Number.isNaN(epoch)) return null;
  const { day, month, year } = tashkentDate(epoch);
  const monthName = t(`staticPage.months.m${month}` as MessageKey);
  const key = year === tashkentDate(now).year ? 'staticPage.date' : 'staticPage.dateWithYear';
  return t(key, { day, month: monthName, year });
}

/** Yetkazish jadvali qatori: narx so'mda, null — «Menejer bilan kelishiladi», 0 — «Bepul» */
export interface DeliveryRow {
  key: 'tashkentCity' | 'tashkentRegion' | 'otherRegions' | 'pickup';
  price: number | null;
  /** Olib ketish manzili */
  note?: string;
}

/**
 * «Yetkazib berish va to'lov» jadvali — faqat sozlamalardagi qiymatlar (TC4), buyurtmadagi hisob bilan bir xil
 * (API `deliveryFeeFor`, orders/order-pricing.ts):
 * - olib ketish har doim bepul — manzili bo'lsa «Do'kondan olib ketish: bepul» qatori;
 * - `freeFrom` hudud narxidan oldin tekshiriladi: `freeFrom: 0` — kuryer har qanday buyurtmada, har qanday hududda
 *   bepul (narxi kelishiladigan hududda ham), jadval ham «Bepul» deydi.
 * Hech qanday ma'lumot yo'q bo'lsa — bo'sh ro'yxat (jadval chiqmaydi).
 */
export function deliveryRows(delivery: DeliveryPrices): DeliveryRow[] {
  const alwaysFree = delivery.freeFrom === 0;
  const zone = (price: number | null) => (alwaysFree ? 0 : price);
  const zones: DeliveryRow[] = [
    { key: 'tashkentCity', price: zone(delivery.tashkentCity) },
    { key: 'tashkentRegion', price: zone(delivery.tashkentRegion) },
    { key: 'otherRegions', price: zone(delivery.otherRegions) },
  ];
  const pickup: DeliveryRow[] = delivery.pickupAddress
    ? [{ key: 'pickup', price: 0, note: delivery.pickupAddress }]
    : [];
  if (zones.every((zone) => zone.price === null) && !pickup.length) return [];
  return [...zones, ...pickup];
}

/** Xarita havolalari: do'kon manzili bo'yicha (sozlamalarda koordinata yo'q — xarita manzilni o'zi topadi) */
export interface MapLinks {
  /** Sahifaga joylanadigan Yandex xarita vidjeti */
  embed: string;
  /** «Xaritada ochish» — Yandex Xaritalar (telefonda ilovasi bo'lsa — ilovada) */
  yandex: string;
  google: string;
}

const YANDEX_LANG: Record<Locale, string> = { uz: 'uz_UZ', ru: 'ru_RU' };

export function mapLinks(address: string, locale: Locale): MapLinks {
  const query = encodeURIComponent(address.trim());
  return {
    // `ol=geo` — faqat manzillar orasidan qidiradi: birinchi topilgani tanlanadi va nuqta qo'yiladi
    // (busiz vidjet «10 ta topildi» ro'yxatini ko'rsatadi, nuqta tanlanmaydi)
    embed: `https://yandex.uz/map-widget/v1/?text=${query}&z=16&ol=geo&lang=${YANDEX_LANG[locale]}`,
    yandex: `https://yandex.uz/maps/?text=${query}`,
    google: `https://www.google.com/maps/search/?api=1&query=${query}`,
  };
}
