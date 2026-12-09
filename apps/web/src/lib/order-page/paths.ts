import { localePath, type Locale } from '@/i18n/config';
import { siteUrl } from '@/lib/site-url';

/** Reklama buyurtma sahifasi (FE-08, TZ 4.1): `/uz/order/<slug>` */
export function orderPath(locale: Locale, slug: string): string {
  return localePath(locale, `/order/${slug}`);
}

/** To'liq havola (OG, Telegram xabari) — utm'siz */
export function orderUrl(locale: Locale, slug: string): string {
  return `${siteUrl()}${orderPath(locale, slug)}`;
}

/** Buyurtma tokeni (UUID) — rahmat sahifasi faqat shu bilan ochiladi */
export const ORDER_TOKEN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Rahmat sahifasi so'rov parametri: `/uz/order/<slug>/success?t=<token>` */
export const ORDER_TOKEN_PARAM = 't';

/**
 * Rahmat sahifasi yo'li, tokensiz: `/uz/order/<slug>/success`. Server Purchase'ning `event_source_url` i shu (META-06
 * TC7): «URL ichida /success» custom conversion Pixel Purchase'i yetmagan buyurtmani ham sanaydi.
 */
export function orderSuccessBasePath(locale: Locale, slug: string): string {
  return `${orderPath(locale, slug)}/success`;
}

/** Rahmat sahifasi — alohida manzil (sahifa yangilansa ham ochiladi, Purchase qayta ketmaydi) */
export function orderSuccessPath(locale: Locale, slug: string, token: string): string {
  return `${orderSuccessBasePath(locale, slug)}?${ORDER_TOKEN_PARAM}=${encodeURIComponent(token)}`;
}
