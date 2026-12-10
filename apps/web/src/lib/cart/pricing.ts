import type { DeliveryMethod, DeliveryZone } from '@/lib/api/orders';
import type { DeliveryPrices } from '@/lib/api/types';

/**
 * Savat summasi brauzerda — server javobini kutmasdan (TC2: miqdor o'zgarsa summa darhol yangilanadi).
 * Formula API dagi bilan aynan bir xil (apps/api/src/orders/order-pricing.ts `priceCart` va `deliveryFeeFor`);
 * server javobi kelgach uning qiymatlari ko'rsatiladi.
 */

/** Yetkazish: olib ketish — bepul; kuryer — hudud narxi yoki chegaradan oshsa bepul; null — menejer aytadi */
export function deliveryFee(
  method: DeliveryMethod | null,
  zone: DeliveryZone,
  subtotal: number,
  settings: Pick<DeliveryPrices, 'tashkentCity' | 'tashkentRegion' | 'otherRegions' | 'freeFrom'>,
): number | null {
  if (method === null) return null;
  if (method === 'PICKUP') return 0;
  if (settings.freeFrom !== null && subtotal >= settings.freeFrom) return 0;
  return {
    TASHKENT_CITY: settings.tashkentCity,
    TASHKENT_REGION: settings.tashkentRegion,
    OTHER: settings.otherRegions,
  }[zone];
}

export interface PricedItem {
  quantity: number;
  /** Chegirmasiz narx */
  basePrice: number;
  /** Hozirgi narx */
  unitPrice: number;
}

export interface CartTotals {
  /** Dona soni */
  count: number;
  /** Chegirmasiz jami */
  itemsTotal: number;
  discount: number;
  /** Mahsulotlar (chegirma bilan) */
  subtotal: number;
  deliveryFee: number | null;
  /** Mahsulotlar + yetkazish (narxi ma'lum bo'lsa) */
  total: number;
}

export function cartTotals(
  items: readonly PricedItem[],
  method: DeliveryMethod | null,
  zone: DeliveryZone,
  settings: Pick<DeliveryPrices, 'tashkentCity' | 'tashkentRegion' | 'otherRegions' | 'freeFrom'>,
): CartTotals {
  let count = 0;
  let itemsTotal = 0;
  let subtotal = 0;
  for (const item of items) {
    count += item.quantity;
    // Eski narx hozirgisidan past bo'lishi mumkin emas (ma'lumot buzilgan bo'lsa ham chegirma manfiy chiqmasin)
    itemsTotal += Math.max(item.basePrice, item.unitPrice) * item.quantity;
    subtotal += item.unitPrice * item.quantity;
  }
  const fee = deliveryFee(method, zone, subtotal, settings);
  return {
    count,
    itemsTotal,
    discount: itemsTotal - subtotal,
    subtotal,
    deliveryFee: fee,
    total: subtotal + (fee ?? 0),
  };
}

/** Chegirma foizi (butun): 239 000 → 189 000 = 21 */
export function discountPercent(basePrice: number, unitPrice: number): number | null {
  if (!(basePrice > unitPrice) || basePrice <= 0) return null;
  return Math.round(((basePrice - unitPrice) / basePrice) * 100);
}
