import type { Locale } from '../common/locale.js';
import { DiscountType, PromotionScope, PromotionStatus } from '../generated/prisma/enums.js';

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
 * Yagona hisob shu yerda: katalog, savat, buyurtma va Meta feed bir xil narx ko'radi.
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

export interface EnginePromotion extends DiscountRule {
  id: number;
  scope: PromotionScope;
  productIds: ReadonlySet<number>;
  categoryIds: ReadonlySet<number>;
  endsAt: Date;
}

export interface EngineProduct {
  id: number;
  price: number;
  categoryId: number | null;
  /** Kategoriyaning otasi: ota kategoriyaga e'lon qilingan aksiya bolalariga ham tegadi */
  parentCategoryId: number | null;
}

/** Aksiya shu mahsulotga tegadimi (qamrov bo'yicha) */
export function appliesTo(promotion: Pick<EnginePromotion, 'scope' | 'productIds' | 'categoryIds'>, product: EngineProduct): boolean {
  if (promotion.scope === PromotionScope.ALL) return true;
  if (promotion.scope === PromotionScope.PRODUCTS) return promotion.productIds.has(product.id);
  return (
    (product.categoryId !== null && promotion.categoryIds.has(product.categoryId)) ||
    (product.parentCategoryId !== null && promotion.categoryIds.has(product.parentCategoryId))
  );
}

/**
 * Bir nechta faol aksiya to'g'ri kelsa — eng katta chegirma (eng past narx), chegirmalar qo'shilmaydi.
 * Teng bo'lsa — avval yaratilgani (kichik id), natija har safar bir xil.
 */
export function bestSale(product: EngineProduct, promotions: readonly EnginePromotion[]): { salePrice: number; promotion: EnginePromotion } | null {
  let best: { salePrice: number; promotion: EnginePromotion } | null = null;
  for (const promotion of promotions) {
    if (!appliesTo(promotion, product)) continue;
    const salePrice = salePriceFor(product.price, promotion);
    if (salePrice === null) continue;
    if (!best || salePrice < best.salePrice || (salePrice === best.salePrice && promotion.id < best.promotion.id)) {
      best = { salePrice, promotion };
    }
  }
  return best;
}

/** Vaqt bo'yicha holat (o'chirilgan aksiya bundan mustasno) */
export function statusAt(startsAt: Date, endsAt: Date, now: Date): PromotionStatus {
  if (endsAt <= now) return PromotionStatus.ENDED;
  return startsAt <= now ? PromotionStatus.ACTIVE : PromotionStatus.SCHEDULED;
}

/** Kartochka va aksiya kartasidagi belgi: «−20%», «−50 000 soʻm» (ʻ — U+02BB, saytdagi narxlar bilan bir xil), «Maxsus narx» */
export function promotionBadge(rule: Pick<DiscountRule, 'type' | 'value'>, locale: Locale = 'uz'): string {
  if (rule.type === DiscountType.PERCENT) return `−${rule.value}%`;
  if (rule.type === DiscountType.AMOUNT) {
    const amount = rule.value.toLocaleString('ru-RU').replace(/ /g, ' ');
    return locale === 'ru' ? `−${amount} сум` : `−${amount} soʻm`;
  }
  return locale === 'ru' ? 'Спеццена' : 'Maxsus narx';
}
