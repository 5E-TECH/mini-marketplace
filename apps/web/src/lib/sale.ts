import type { ProductCardData } from './api/types';

/**
 * Chegirma hozir amaldami. API aksiya tugagach ham ~30 soniyagacha eski narxni qaytaradi (aksiyalar har
 * 30 soniyada tekshiriladi) — muddati o'tgan chegirma oddiy narx sifatida ko'rsatiladi.
 */
export function isSaleActive(
  product: Pick<ProductCardData, 'salePrice' | 'saleEndsAt'>,
  now: number = Date.now(),
): boolean {
  return product.salePrice != null && (!product.saleEndsAt || Date.parse(product.saleEndsAt) > now);
}

/**
 * Muddat tugagach sahifa yangilanadi (ms): +1 s — server tugagan aksiyani endi ko'rsatmaydi;
 * +35 s — API aksiyalarni har 30 soniyada qayta hisoblaydi (mahsulotga boshqa aksiya narxi tushishi mumkin).
 */
export const EXPIRY_REFRESH_DELAYS = [1_000, 35_000] as const;

const LAST_REFRESH = EXPIRY_REFRESH_DELAYS[EXPIRY_REFRESH_DELAYS.length - 1] ?? 0;

/**
 * Blokdagi eng yaqin muddat (epoch ms): hali tugamagan yoki oxirgi yangilanishi hali oldinda bo'lgan
 * (yaqinda tugagan) vaqt. Bunday vaqt yo'q bo'lsa — null.
 */
export function nextExpiry(times: readonly (string | null | undefined)[], now: number = Date.now()): number | null {
  let next: number | null = null;
  for (const time of times) {
    if (!time) continue;
    const at = Date.parse(time);
    if (Number.isNaN(at) || at + LAST_REFRESH <= now) continue;
    if (next === null || at < next) next = at;
  }
  return next;
}
