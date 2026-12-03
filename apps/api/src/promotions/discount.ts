import { DiscountType } from '../generated/prisma/enums.js';

export interface DiscountRule {
  type: DiscountType;
  /** PERCENT: 1..99; AMOUNT va FIXED_PRICE: so'm */
  value: number;
  /** 1 (yaxlitlamaslik), 1000 yoki 10000 */
  rounding: number;
}

/**
 * Aksiya bo'yicha chegirmali narx. Chegirma bo'lmasa (natija narxdan kichik emas yoki 0 dan oshmasa) — `null`.
 * Yaxlitlash — eng yaqin songacha (239 000 × 0.8 = 191 200 → 191 000).
 * Yagona hisob shu yerda: katalog, savat, buyurtma va Meta feed bir xil narx ko'radi (BE-08 shu funksiyani ishlatadi).
 */
export function salePriceFor(price: number, rule: DiscountRule): number | null {
  if (price <= 0) return null;
  const raw =
    rule.type === DiscountType.PERCENT
      ? (price * (100 - rule.value)) / 100
      : rule.type === DiscountType.AMOUNT
        ? price - rule.value
        : rule.value;
  const rounded = rule.rounding > 1 ? Math.round(raw / rule.rounding) * rule.rounding : Math.round(raw);
  return rounded > 0 && rounded < price ? rounded : null;
}
