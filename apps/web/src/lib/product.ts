import { localePath, type Locale } from '@/i18n/config';
import type { Availability, ProductCardData } from '@/lib/api/types';
import { isSaleActive } from '@/lib/sale';
import { siteUrl } from '@/lib/site-url';

/** Mahsulot sahifasi (FE-07) uchun sof funksiyalar: server va brauzerda bir xil ishlaydi. */

/**
 * Bitta mahsulotdan ko'pi bilan (API: `availability.ts` → `MAX_ORDER_QUANTITY`, savatda `CART_MAX_QUANTITY` —
 * bir xil, spec tekshiradi). `lib/cart/store` bu yerga import qilinmaydi: u React hook'lari bilan, server
 * komponentlari esa bu faylni ishlatadi.
 */
export const MAX_ORDER_QUANTITY = 99;

/**
 * Galereyadagi asosiy rasm qanchalik keng chiziladi: mobil — ekran eni, 600–899 px — 480 px, desktop — ustunning
 * ~45% i (1280 px dan keyin 560 px). Brauzer `srcset` dan shunga mos nusxani oladi; sahifa `<head>` dagi LCP
 * preload'i ham aynan shu qiymat bilan (aks holda rasm ikki marta yuklanadi).
 */
export const GALLERY_MAIN_SIZES = '(min-width: 1280px) 560px, (min-width: 900px) 45vw, (min-width: 600px) 480px, 100vw';

export function productPath(locale: Locale, slug: string): string {
  return localePath(locale, `/product/${slug}`);
}

/** To'liq havola (Telegram xabari, OG, kanonik) — `NEXT_PUBLIC_SITE_URL` bilan, utm'siz */
export function productUrl(locale: Locale, slug: string): string {
  return `${siteUrl()}${productPath(locale, slug)}`;
}

/** Mijoz hozir to'laydigan narx: chegirma amalda bo'lsa — chegirmali, aks holda asl narx */
export function currentPrice(product: Pick<ProductCardData, 'price' | 'salePrice' | 'saleEndsAt'>, now?: number) {
  return isSaleActive(product, now) && product.salePrice != null ? product.salePrice : product.price;
}

/**
 * Savatga yana qancha qo'shish mumkin: mahsulot cheklovi (qoldiq yoki «Buyurtma asosida» — 99) minus savatda
 * turgani. Qoldiq 1, savatda 0 → 1; qoldiq 1, savatda 1 → 0.
 */
export function addableQuantity(availability: Pick<Availability, 'canOrder' | 'maxQuantity'>, inCart: number): number {
  if (!availability.canOrder) return 0;
  return Math.max(0, Math.min(availability.maxQuantity, MAX_ORDER_QUANTITY) - Math.max(0, inCart));
}

/** Tanlangan miqdor 1 dan `limit` gacha (limit 0 bo'lsa ham 1 — tugma o'zi faol emas) */
export function clampQuantity(value: number, limit: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.min(Math.max(1, Math.trunc(value)), Math.max(1, limit));
}

/**
 * «Mavjud — 12 dona» dagi son. API qoldiqni 99 bilan cheklab beradi (`maxQuantity`), shuning uchun 99 — «ko'p»,
 * son ko'rsatilmaydi. «Buyurtma asosida» va «Tugagan» da son yo'q.
 */
export function stockCount(availability: Pick<Availability, 'code' | 'maxQuantity'>): number | null {
  if (availability.code !== 'IN_STOCK' && availability.code !== 'LOW_STOCK') return null;
  return availability.maxQuantity > 0 && availability.maxQuantity < MAX_ORDER_QUANTITY
    ? availability.maxQuantity
    : null;
}

/** Telegram'da xabar maydoniga matn qo'yilgan havola: `https://t.me/<nom>?text=…` (core.telegram.org/api/links) */
export function telegramMessageHref(telegram: string, text: string): string {
  return `${telegram}?text=${encodeURIComponent(text)}`;
}

export type ProductVideo =
  | { kind: 'youtube'; id: string; start: number }
  /** `poster` — muharrirdagi video muqovasi (mahsulot videosida yo'q) */
  | { kind: 'file'; src: string; poster?: string };

const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;
const YOUTUBE_HOSTS = /^(?:www\.|m\.|music\.)?(?:youtube\.com|youtube-nocookie\.com)$/i;
const VIDEO_FILE = /\.(?:mp4|webm|m4v|mov)$/i;

/** «90», «1m30s», «1h2m3s» → soniya */
function parseStart(value: string | null): number {
  if (!value) return 0;
  if (/^\d+$/.test(value)) return Number(value);
  const match = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(value);
  if (!match) return 0;
  return Number(match[1] ?? 0) * 3600 + Number(match[2] ?? 0) * 60 + Number(match[3] ?? 0);
}

/**
 * Mahsulot videosi (`videoUrl`): YouTube havolasi (watch, youtu.be, shorts, embed) yoki video fayl (mp4, webm).
 * Boshqa havola — null (galereyada chiqmaydi).
 */
export function parseVideo(url: string | null | undefined): ProductVideo | null {
  if (!url) return null;
  let parsed: URL;
  try {
    parsed = new URL(url.trim());
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;

  let id: string | undefined;
  if (/^(?:www\.)?youtu\.be$/i.test(parsed.hostname)) id = parsed.pathname.split('/')[1];
  else if (YOUTUBE_HOSTS.test(parsed.hostname)) {
    const [first, second] = parsed.pathname.split('/').slice(1);
    id =
      first === 'watch'
        ? (parsed.searchParams.get('v') ?? undefined)
        : ['shorts', 'embed', 'live'].includes(first ?? '')
          ? second
          : undefined;
  }
  if (id !== undefined) {
    return YOUTUBE_ID.test(id)
      ? { kind: 'youtube', id, start: parseStart(parsed.searchParams.get('t') ?? parsed.searchParams.get('start')) }
      : null;
  }
  return VIDEO_FILE.test(parsed.pathname) ? { kind: 'file', src: parsed.toString() } : null;
}

type SearchParams = Record<string, string | string[] | undefined>;

/** Sahifa `searchParams` → «?utm_source=…» (tartib saqlanadi); bo'sh bo'lsa — '' */
export function toQueryString(params: SearchParams): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined) continue;
    for (const item of Array.isArray(value) ? value : [value]) search.append(key, item);
  }
  const query = search.toString();
  return query ? `?${query}` : '';
}
