import type { Locale } from '../common/locale.js';

/** «Kam qoldi» chegarasi (ADM-04: qoldiq ≤ 5). */
export const LOW_STOCK_LABEL_AT = 5;
/** Bitta qatorga ko'pi bilan */
export const MAX_ORDER_QUANTITY = 99;

export const AvailabilityCode = {
  InStock: 'IN_STOCK',
  LowStock: 'LOW_STOCK',
  MadeToOrder: 'MADE_TO_ORDER',
  OutOfStock: 'OUT_OF_STOCK',
} as const;
export type AvailabilityCode = (typeof AvailabilityCode)[keyof typeof AvailabilityCode];

const LABELS: Record<AvailabilityCode, Record<Locale, string>> = {
  IN_STOCK: { uz: 'Bor', ru: 'В наличии' },
  LOW_STOCK: { uz: 'Kam qoldi', ru: 'Осталось мало' },
  MADE_TO_ORDER: { uz: 'Buyurtma asosida', ru: 'Под заказ' },
  OUT_OF_STOCK: { uz: 'Tugagan', ru: 'Нет в наличии' },
};

export interface Availability {
  code: AvailabilityCode;
  label: string;
  /** Buyurtma berish mumkinmi */
  canOrder: boolean;
  /** Savatda tanlash mumkin bo'lgan eng ko'p miqdor */
  maxQuantity: number;
}

/**
 * Mavjudlik: Bor / Kam qoldi / Buyurtma asosida / Tugagan.
 * Qoldiq bor bo'lsa — qoldiq bo'yicha; qoldiq 0 bo'lsa «Buyurtma asosida» belgisi hal qiladi.
 */
export function availabilityOf(product: { stock: number; isMadeToOrder: boolean }, locale: Locale = 'uz'): Availability {
  let code: AvailabilityCode;
  if (product.stock > LOW_STOCK_LABEL_AT) code = AvailabilityCode.InStock;
  else if (product.stock > 0) code = AvailabilityCode.LowStock;
  else if (product.isMadeToOrder) code = AvailabilityCode.MadeToOrder;
  else code = AvailabilityCode.OutOfStock;

  // «Buyurtma asosida» — qoldiqdan ko'p ham buyurtma qilsa bo'ladi
  const maxQuantity = product.isMadeToOrder ? MAX_ORDER_QUANTITY : Math.min(Math.max(product.stock, 0), MAX_ORDER_QUANTITY);
  return { code, label: LABELS[code][locale], canOrder: maxQuantity > 0, maxQuantity };
}

/** Chegirma foizi «-20%» belgisi uchun (butun songacha). */
export function discountPercent(price: number, salePrice: number | null): number | null {
  if (salePrice === null || price <= 0 || salePrice >= price) return null;
  return Math.round((1 - salePrice / price) * 100);
}
