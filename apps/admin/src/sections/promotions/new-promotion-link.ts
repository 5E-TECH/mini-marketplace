/**
 * Mahsulotlar ro'yxatidagi «Chegirma berish» → aksiya formasi (ADM-08) bilan kelishuv:
 *
 *   /promotions/new?products=12,15,31
 *
 * Forma qamrovni «Tanlangan mahsulotlar» (`scope: 'PRODUCTS'`) qilib, `productIds` ni shu ro'yxat bilan to'ldiradi.
 * Tartib saqlanadi, takrorlar va noto'g'ri qiymatlar tashlanadi; API ko'pi bilan 5 000 ta qabul qiladi.
 */
export const NEW_PROMOTION_PATH = '/promotions/new';
export const PROMOTION_PRODUCTS_PARAM = 'products';
export const MAX_PROMOTION_PRODUCTS = 5_000;

export function newPromotionPath(productIds: readonly number[]): string {
  const params = new URLSearchParams({ [PROMOTION_PRODUCTS_PARAM]: productIds.join(',') });
  // Vergul o'qilishi oson bo'lsin: products=1,2,3 (URLSearchParams uni %2C qiladi)
  return `${NEW_PROMOTION_PATH}?${params.toString().replaceAll('%2C', ',')}`;
}

export function parsePromotionProducts(params: URLSearchParams): number[] {
  const ids = (params.get(PROMOTION_PRODUCTS_PARAM) ?? '')
    .split(',')
    .map((part) => part.trim())
    .filter((part) => /^\d{1,9}$/.test(part))
    .map(Number)
    .filter((id) => id > 0);
  return [...new Set(ids)].slice(0, MAX_PROMOTION_PRODUCTS);
}
