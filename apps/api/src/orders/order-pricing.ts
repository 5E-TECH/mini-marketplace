import { type Locale, localized } from '../common/locale.js';
import { availabilityOf } from '../products/availability.js';

export type DeliveryMethodInput = 'PICKUP' | 'COURIER';
export type DeliveryZone = 'TASHKENT_CITY' | 'TASHKENT_REGION' | 'OTHER';

/** Sozlamalardagi yetkazish narxlari (so'm); null — «menejer bilan kelishiladi» */
export interface DeliverySettings {
  tashkentCity: number | null;
  tashkentRegion: number | null;
  otherRegions: number | null;
  /** Shu summadan boshlab kuryer bepul */
  freeFrom: number | null;
}

export interface PricingProduct {
  id: number;
  slug: string;
  sku: string;
  nameUz: string;
  nameRu: string | null;
  price: number;
  salePrice: number | null;
  activePromotionId: number | null;
  stock: number;
  isMadeToOrder: boolean;
  published: boolean;
}

export interface CartItem {
  productId: number;
  quantity: number;
  /** Mijoz ko'rgan narx — faqat taqqoslash uchun, hisobga olinmaydi */
  price?: number;
}

export interface PricedLine {
  productId: number;
  slug: string;
  sku: string;
  name: string;
  nameUz: string;
  quantity: number;
  basePrice: number;
  unitPrice: number;
  lineTotal: number;
  discount: number;
  promotionId: number | null;
  maxQuantity: number;
}

export interface CartProblem {
  productId: number;
  code: 'UNAVAILABLE' | 'INSUFFICIENT_STOCK';
  message: string;
  available?: number;
}

export interface PriceChange {
  productId: number;
  name: string;
  was: number;
  now: number;
}

export interface CartPricing {
  lines: PricedLine[];
  problems: CartProblem[];
  priceChanges: PriceChange[];
  /** Chegirmasiz narxlar yig'indisi */
  itemsTotal: number;
  discount: number;
  /** Mahsulotlar (chegirma bilan) */
  subtotal: number;
  deliveryFee: number | null;
  deliveryNote: string | null;
  total: number;
}

const DELIVERY_NOTE: Record<Locale, string> = {
  uz: 'Yetkazish narxini menejer aytadi',
  ru: 'Стоимость доставки сообщит менеджер',
};

/** Yetkazish narxi: olib ketish — bepul; kuryer — hudud narxi yoki chegaradan oshsa bepul; usul tanlanmagan — kelishiladi */
export function deliveryFeeFor(method: DeliveryMethodInput | null, zone: DeliveryZone, subtotal: number, settings: DeliverySettings): number | null {
  if (method === null) return null;
  if (method === 'PICKUP') return 0;
  if (settings.freeFrom !== null && subtotal >= settings.freeFrom) return 0;
  return { TASHKENT_CITY: settings.tashkentCity, TASHKENT_REGION: settings.tashkentRegion, OTHER: settings.otherRegions }[zone];
}

/**
 * Savat narxi — faqat serverdagi narxlar bilan (mijoz yuborgan narx hisobga olinmaydi, faqat «narx o'zgardi» xabari uchun).
 * Bir mahsulot ikki marta kelsa — miqdorlari qo'shiladi.
 */
export function priceCart(
  items: readonly CartItem[],
  products: ReadonlyMap<number, PricingProduct>,
  delivery: { method: DeliveryMethodInput | null; zone: DeliveryZone; settings: DeliverySettings },
  locale: Locale = 'uz',
): CartPricing {
  const merged = new Map<number, CartItem>();
  for (const item of items) {
    const existing = merged.get(item.productId);
    merged.set(item.productId, existing ? { ...existing, quantity: existing.quantity + item.quantity } : { ...item });
  }

  const lines: PricedLine[] = [];
  const problems: CartProblem[] = [];
  const priceChanges: PriceChange[] = [];
  for (const item of merged.values()) {
    const product = products.get(item.productId);
    if (!product?.published) {
      problems.push({ productId: item.productId, code: 'UNAVAILABLE', message: 'Mahsulot sotuvda yo‘q' });
      continue;
    }
    const name = localized(product.nameUz, product.nameRu, locale);
    const { maxQuantity } = availabilityOf(product);
    if (item.quantity > maxQuantity) {
      problems.push({
        productId: product.id,
        code: 'INSUFFICIENT_STOCK',
        message: maxQuantity > 0 ? `«${name}» dan faqat ${maxQuantity} dona bor` : `«${name}» tugagan`,
        available: maxQuantity,
      });
      continue;
    }
    const unitPrice = product.salePrice ?? product.price;
    if (item.price !== undefined && item.price !== unitPrice) priceChanges.push({ productId: product.id, name, was: item.price, now: unitPrice });
    lines.push({
      productId: product.id,
      slug: product.slug,
      sku: product.sku,
      name,
      nameUz: product.nameUz,
      quantity: item.quantity,
      basePrice: product.price,
      unitPrice,
      lineTotal: unitPrice * item.quantity,
      discount: (product.price - unitPrice) * item.quantity,
      promotionId: product.salePrice !== null ? product.activePromotionId : null,
      maxQuantity,
    });
  }

  const itemsTotal = lines.reduce((sum, line) => sum + line.basePrice * line.quantity, 0);
  const subtotal = lines.reduce((sum, line) => sum + line.lineTotal, 0);
  const deliveryFee = deliveryFeeFor(delivery.method, delivery.zone, subtotal, delivery.settings);
  return {
    lines,
    problems,
    priceChanges,
    itemsTotal,
    discount: itemsTotal - subtotal,
    subtotal,
    deliveryFee,
    deliveryNote: deliveryFee === null ? DELIVERY_NOTE[locale] : null,
    total: subtotal + (deliveryFee ?? 0),
  };
}
