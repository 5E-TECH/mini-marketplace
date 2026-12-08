import type { AvailabilityCode, ProductDetail } from '@/lib/api/types';

const SCHEMA = 'https://schema.org';

/**
 * Google qo'llaydigan qiymatlar (Product snippets / Merchant listings): `MadeToOrder` ular orasida yo'q. Buyurtma
 * asosidagi mahsulotni hozir buyurtma qilish mumkin (`canOrder`) — `InStock`. Tayyorlash muddati API da yo'q.
 */
const AVAILABILITY: Record<AvailabilityCode, string> = {
  IN_STOCK: `${SCHEMA}/InStock`,
  LOW_STOCK: `${SCHEMA}/LimitedAvailability`,
  MADE_TO_ORDER: `${SCHEMA}/InStock`,
  OUT_OF_STOCK: `${SCHEMA}/OutOfStock`,
};

export type ProductJsonLdInput = Pick<
  ProductDetail,
  'name' | 'sku' | 'brand' | 'shortDescription' | 'seo' | 'images' | 'breadcrumbs' | 'availability' | 'price'
> & { saleEndsAt: string | null };

export interface ProductOffer {
  /** Mijoz hozir to'laydigan narx (sahifadagi bilan bir xil: `currentPrice`) */
  price: number;
  /** Chegirma hozir amaldami (`isSaleActive`) — bo'lsa asl narx chizilgan narx sifatida beriladi */
  onSale: boolean;
  /** Mahsulot sahifasining kanonik to'liq manzili */
  url: string;
}

/**
 * schema.org Product (Google «Product snippets» va «Merchant listings» talablari): nom, rasm, tavsif, artikul,
 * brend, kategoriya va bitta `Offer` — narx (UZS), mavjudlik, holat, kanonik manzil.
 *
 * Chegirma amalda bo'lsa: `price` — chegirmali narx, asl narx `priceSpecification` da `StrikethroughPrice`,
 * muddati bo'lsa `priceValidUntil`. Chegirma tugagach (sahifa so'rovda yoki `RefreshOnExpiry` bilan qayta
 * chiziladi) — oddiy narx, chizilgan narx va muddat yo'qoladi: schema sahifadagi narx bilan doim bir xil.
 */
export function productJsonLd(product: ProductJsonLdInput, offer: ProductOffer) {
  const description = product.shortDescription ?? product.seo.description;
  const struck = offer.onSale && product.price > offer.price;
  return {
    '@context': SCHEMA,
    '@type': 'Product',
    name: product.name,
    url: offer.url,
    sku: product.sku,
    ...(product.brand ? { brand: { '@type': 'Brand', name: product.brand } } : {}),
    ...(description ? { description } : {}),
    ...(product.images.length ? { image: product.images.map((image) => image.url) } : {}),
    ...(product.breadcrumbs.length ? { category: product.breadcrumbs.map((item) => item.name).join(' > ') } : {}),
    offers: {
      '@type': 'Offer',
      url: offer.url,
      priceCurrency: 'UZS',
      price: offer.price,
      availability: AVAILABILITY[product.availability.code],
      itemCondition: `${SCHEMA}/NewCondition`,
      ...(struck
        ? {
            priceSpecification: {
              '@type': 'UnitPriceSpecification',
              priceType: `${SCHEMA}/StrikethroughPrice`,
              price: product.price,
              priceCurrency: 'UZS',
            },
          }
        : {}),
      ...(struck && product.saleEndsAt ? { priceValidUntil: product.saleEndsAt.slice(0, 10) } : {}),
    },
  };
}

/** JSON-LD skript matni: `<` kodlanadi — matndagi «</script>» skriptni yopib qo'ymaydi */
export function jsonLdText(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}
