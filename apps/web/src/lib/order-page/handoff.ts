import { LOCALES, type Locale } from '@/i18n/config';
import { API_UNAVAILABLE, ApiError, apiFetch, isMissingError } from '@/lib/api/client';
import type { OrderPageData } from '@/lib/api/types';

/**
 * Reklama buyurtma sahifasi (`/uz/order/<slug>`) hujjat so'rovida: ma'lumotni proxy oladi, sahifa o'sha javobni
 * ishlatadi — API ga bitta so'rov, bitta qaror.
 *
 * Nega: Next sahifadagi xatoni serverda chiza olmaydi — `error.tsx` faqat brauzerda, HTML esa bo'sh `__next_error__`
 * qobig'i (JavaScript'siz oq sahifa, werr-new-02). Shuning uchun sahifa API xatosida xato ko'rinishini o'zi chizadi
 * (`OrderPageError`, HTML ning o'zida), holat kodini (503) esa faqat proxy qo'ya oladi — u sahifadan oldin ishlaydi.
 * Proxy va sahifa bir xil natijaga qarashi uchun proxy olgan javob sahifaga beriladi: sahifa API ni qayta so'ramaydi
 * (aks holda reklama tashrifi API ning IP bo'yicha cheklovini ikki barobar tez yeb qo'yardi).
 */

/** API javobi: bor (eski slug — yangisiniki), yo'q (404/400) yoki API ishlamadi (5xx, 429, tarmoq, vaqt tugadi) */
export type OrderPageOutcome =
  { kind: 'found'; data: OrderPageData } | { kind: 'missing' } | { kind: 'failed'; error: unknown };

/** Buyurtma sahifasi ma'lumoti (`GET /catalog/order-page/:slug`) — proxy va sahifa uchun bitta qoida */
export async function fetchOrderPage(
  locale: Locale,
  slug: string,
  ipHeaders: Record<string, string> | undefined,
): Promise<OrderPageOutcome> {
  try {
    const data = await apiFetch<OrderPageData>(`/catalog/order-page/${encodeURIComponent(slug)}`, {
      locale,
      cache: 'no-store',
      headers: ipHeaders,
    });
    return { kind: 'found', data };
  } catch (error) {
    return isMissingError(error) ? { kind: 'missing' } : { kind: 'failed', error };
  }
}

/** `/{til}/order/<slug>` — aynan bitta slug (`/uz/order/<slug>/success` emas) */
const ORDER_PAGE_PATH = new RegExp(`^/(${LOCALES.join('|')})/order/([^/]+)$`);
/** Boshqaruv belgisi (`%00` — NUL, yangi qator…) bor slug bazada bo'lmaydi: slug faqat `a-z0-9-` */
const CONTROL_CHAR = /\p{Cc}/u;

/**
 * Manzil buyurtma sahifasimi: `{ locale, slug }`, bunday slug bo'lishi mumkin emas (ochib bo'lmaydi, boshqaruv
 * belgisi bor) — `'missing'` (API ga so'ralmaydi), boshqa sahifa — null.
 */
export function matchOrderPage(pathname: string): { locale: Locale; slug: string } | 'missing' | null {
  const match = ORDER_PAGE_PATH.exec(pathname);
  if (!match) return null;
  let slug: string;
  try {
    slug = decodeURIComponent(match[2] ?? '');
  } catch {
    return 'missing';
  }
  return CONTROL_CHAR.test(slug) ? 'missing' : { locale: match[1] as Locale, slug };
}

/** Proxy → sahifa: so'rov sarlavhasi (`<holat>:<id>`). Mijoz yuborgani hisobga olinmaydi — proxy uni almashtiradi */
export const ORDER_PAGE_HEADER = 'x-nafis-order-page';
/** Sahifa shu vaqt ichida olmasa (mijoz ketib qoldi) — o'chiriladi, ms */
export const HANDOFF_TTL_MS = 30_000;
/** Bir vaqtda turishi mumkin bo'lgan eng ko'p javob: xotira o'smaydi */
const MAX_HANDOFFS = 500;

interface Handoff {
  locale: Locale;
  slug: string;
  outcome: OrderPageOutcome;
  expires: number;
}

/**
 * Proxy va sahifa bitta Node jarayonida, lekin alohida bundle'larda — modul o'zgaruvchisi ikkalasida boshqa-boshqa.
 * Umumiy joy — `globalThis` (`Symbol.for` kaliti). Topilmasa (boshqa jarayon) sahifa API ni o'zi so'raydi.
 */
const STORE_KEY = Symbol.for('tarvuz.orderPageHandoff');
function store(): Map<string, Handoff> {
  const global = globalThis as typeof globalThis & { [STORE_KEY]?: Map<string, Handoff> };
  return (global[STORE_KEY] ??= new Map());
}

/** Proxy: javobni sahifaga qoldiradi, sarlavha qiymatini qaytaradi */
export function handOffOrderPage(locale: Locale, slug: string, outcome: OrderPageOutcome, now = Date.now()): string {
  const entries = store();
  for (const [id, entry] of entries) {
    if (entry.expires > now && entries.size < MAX_HANDOFFS) break;
    entries.delete(id);
  }
  const id = crypto.randomUUID();
  entries.set(id, { locale, slug, outcome, expires: now + HANDOFF_TTL_MS });
  return `${outcome.kind === 'failed' ? 'failed' : 'found'}:${id}`;
}

/**
 * Sahifa: proxy olgan javob (bir marta — olingach o'chiriladi). Javob topilmasa, lekin proxy «API ishlamadi» degan
 * bo'lsa (u holat kodini 503 qilgan) — sahifa ham xato ko'rinishini chizadi, API ni qayta so'ramaydi. Sarlavha yo'q
 * yoki boshqa sahifaniki — undefined (sahifa o'zi so'raydi).
 */
export function takeOrderPage(header: string | null, locale: Locale, slug: string): OrderPageOutcome | undefined {
  const [state, id] = header?.split(':') ?? [];
  if (!id || (state !== 'found' && state !== 'failed')) return undefined;
  const entries = store();
  const entry = entries.get(id);
  entries.delete(id);
  if (entry && entry.locale === locale && entry.slug === slug && entry.expires > Date.now()) return entry.outcome;
  if (state !== 'failed') return undefined;
  return {
    kind: 'failed',
    error: new ApiError({ statusCode: 503, code: API_UNAVAILABLE, message: 'API javob bermadi (proxy tekshiruvi)' }),
  };
}

/** Testlar uchun */
export function clearOrderPageHandoffs() {
  store().clear();
}
