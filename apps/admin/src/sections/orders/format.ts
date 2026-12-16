import type { DeliveryMethod, OrderSource, OrderStatus } from '@/api/orders';
import { addDays, dayMonth, formatMoney, formatNumber, tashkentDay, tashkentTime } from '@/sections/dashboard/format';

export { formatMoney, formatNumber, tashkentDay };

export const STATUS_LABEL: Record<OrderStatus, string> = {
  NEW: 'Yangi',
  CONFIRMED: 'Tasdiqlandi',
  SHIPPED: 'Yuborildi',
  DELIVERED: 'Yetkazildi',
  CANCELLED: 'Bekor qilindi',
};

/** Telefondagi pastki tugma (maket: AdminMobile): keyingi holatga o'tkazish */
export const NEXT_ACTION_LABEL: Partial<Record<OrderStatus, string>> = {
  CONFIRMED: 'Tasdiqlash',
  SHIPPED: 'Yuborildi deb belgilash',
  DELIVERED: 'Yetkazildi deb belgilash',
};

/** Tasdiqlash oynasidagi savol */
export const NEXT_ACTION_QUESTION: Partial<Record<OrderStatus, string>> = {
  CONFIRMED: 'Buyurtmani tasdiqlaysizmi?',
  SHIPPED: 'Buyurtma yuborildimi?',
  DELIVERED: 'Buyurtma mijozga yetkazildimi?',
};

export const SOURCE_LABEL: Record<OrderSource, string> = {
  CART: 'Savat',
  ONE_CLICK: 'Bir klikda',
  ORDER_PAGE: 'Buyurtma sahifasi',
};

export const DIRECT_LABEL = 'Toʻgʻridan-toʻgʻri';

/** UTMsiz buyurtma: API «Toʻgʻridan-toʻgʻri» deb yozadi (eski versiyasi — oddiy apostrof bilan) — panelda doim «ʻ» bilan */
export const utmText = (utm: string) => (/^to.g.ridan-to.g.ri$/i.test(utm) ? DIRECT_LABEL : utm);

export function deliveryLabel(method: DeliveryMethod | null): string {
  if (method === 'PICKUP') return 'Oʻzi olib ketadi';
  if (method === 'COURIER') return 'Kuryer orqali';
  return 'Menejer bilan kelishiladi';
}

/**
 * API matndagi boshqaruv belgilarini (qator ko'chishi, tab) bo'shliqsiz o'chiradi — so'zlar yopishib qolmasin.
 * Izoh va bekor qilish sababi bir qatorli matn sifatida yuboriladi (ko'rinishda baribir qatorga sig'adi).
 */
// oxlint-disable-next-line no-control-regex -- boshqaruv belgilarini aynan shu yerda tozalaymiz
export const singleLine = (value: string) => value.replace(/[\u0000-\u001f\u007f]+/g, ' ');

export function deliveryFeeLabel(fee: number | null): string {
  if (fee === null) return 'kelishiladi';
  if (fee === 0) return 'bepul';
  return formatMoney(fee);
}

const NBSP = ' ';

/** `+998901234567` → «+998 90 123 45 67» (bo'linmas bo'shliq bilan). Boshqa ko'rinish — o'zicha */
export function formatPhone(phone: string): string {
  const match = /^\+998(\d{2})(\d{3})(\d{2})(\d{2})$/.exec(phone);
  if (!match) return phone;
  return ['+998', ...match.slice(1)].join(NBSP);
}

/** Qo'ng'iroq havolasi: faqat `+` va raqamlar */
export const telHref = (phone: string) => `tel:${phone.replace(/[^\d+]/g, '')}`;

/**
 * Telegram'da shu raqam bilan chat (`https://t.me/+998901234567`). Mijoz Telegram'da raqamini yashirgan bo'lsa,
 * Telegram o'zi «topilmadi» deydi — boshqa yo'l yo'q (API mijozning Telegram login'ini saqlamaydi).
 */
export const telegramHref = (phone: string) => `https://t.me/${phone.replace(/[^\d+]/g, '')}`;

/**
 * Ro'yxatdagi vaqt (maket: AdminOrders): «Bugun, 12:04», «Kecha, 18:20», «21-noyabr»; boshqa yil — «21-noyabr 2025».
 * `today` — Toshkent kuni (`YYYY-MM-DD`).
 */
export function listTime(iso: string, today: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const day = tashkentDay(date);
  if (day === today) return `Bugun, ${tashkentTime(date)}`;
  if (day === addDays(today, -1)) return `Kecha, ${tashkentTime(date)}`;
  return day.slice(0, 4) === today.slice(0, 4) ? dayMonth(day) : `${dayMonth(day)} ${day.slice(0, 4)}`;
}

/** To'liq vaqt (tafsilot, tarix): «Bugun, 12:04», «Kecha, 18:20», «21-noyabr, 15:02», boshqa yil — «21-noyabr 2025, 15:02» */
export function fullTime(iso: string, today: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const day = tashkentDay(date);
  const time = tashkentTime(date);
  if (day === today) return `Bugun, ${time}`;
  if (day === addDays(today, -1)) return `Kecha, ${time}`;
  const dayText = day.slice(0, 4) === today.slice(0, 4) ? dayMonth(day) : `${dayMonth(day)} ${day.slice(0, 4)}`;
  return `${dayText}, ${time}`;
}

/** «2026-12-01» → «1-dekabr» (filtr yorlig'i uchun) */
export const dayLabel = (day: string) => dayMonth(day);

export const ordersCount = (count: number) => `${formatNumber(count)} ta buyurtma`;
