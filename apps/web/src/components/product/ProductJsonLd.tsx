import type { Locale } from '@/i18n/config';
import type { AvailabilityCode, ProductDetail } from '@/lib/api/types';
import { productUrl } from '@/lib/product';

const AVAILABILITY: Record<AvailabilityCode, string> = {
  IN_STOCK: 'https://schema.org/InStock',
  LOW_STOCK: 'https://schema.org/LimitedAvailability',
  MADE_TO_ORDER: 'https://schema.org/MadeToOrder',
  OUT_OF_STOCK: 'https://schema.org/OutOfStock',
};

/** schema.org Product (TZ 4): Google va boshqa botlar nom, narx va mavjudlikni sahifa manbasidan o'qiydi */
export function productJsonLd(product: ProductDetail, locale: Locale, price: number, onSale: boolean) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    sku: product.sku,
    ...(product.brand ? { brand: { '@type': 'Brand', name: product.brand } } : {}),
    ...(product.shortDescription || product.seo.description
      ? { description: product.shortDescription ?? product.seo.description }
      : {}),
    ...(product.images.length ? { image: product.images.map((image) => image.url) } : {}),
    ...(product.breadcrumbs.length ? { category: product.breadcrumbs.map((item) => item.name).join(' > ') } : {}),
    offers: {
      '@type': 'Offer',
      url: productUrl(locale, product.slug),
      priceCurrency: 'UZS',
      price,
      availability: AVAILABILITY[product.availability.code],
      ...(onSale && product.saleEndsAt ? { priceValidUntil: product.saleEndsAt.slice(0, 10) } : {}),
    },
  };
}

export function ProductJsonLd({ data }: { data: ReturnType<typeof productJsonLd> }) {
  return (
    <script
      type="application/ld+json"
      // `<` ham kodlanadi: matndagi «</script>» skriptni yopib qo'ymaydi
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }}
    />
  );
}
