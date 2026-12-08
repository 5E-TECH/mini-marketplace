import type { Locale } from '@/i18n/config';
import type { ProductDetail } from '@/lib/api/types';
import { formatPrice } from '@/lib/format';
import { productUrl } from '@/lib/product';
import { canonicalLocale } from '@/lib/seo/alternates';
import type { Languages } from '@/lib/seo/languages';
import { sharePreviewImage } from './links';

/** «Ulashish» oynasi uchun mahsulot (server sahifadan client oynaga — faqat kerakli maydonlar) */
export interface ShareProductData {
  /**
   * Kanonik havola: `NEXT_PUBLIC_SITE_URL` + `/uz/product/<slug>` (utm'siz) — sahifaning `canonical` va `og:url`
   * i bilan bir xil (FE-14)
   */
  url: string;
  slug: string;
  name: string;
  /** Hozirgi narx, formatlangan: «189 000 soʻm» */
  price: string;
  description: string | null;
  image: string | null;
}

/**
 * @param languages sahifa qaysi tillarda bor (`productPageLanguages`): ruscha matni kiritilmagan mahsulot `/ru/…` da
 *   ochilsa ham havola, QR va nusxa — `/uz/…` (kanonik); ruscha nusxasi bor bo'lsa — `/ru/…`
 */
export function shareProduct(
  product: Pick<ProductDetail, 'slug' | 'name' | 'shortDescription' | 'seo' | 'images'>,
  locale: Locale,
  price: number,
  languages: Languages,
): ShareProductData {
  return {
    url: productUrl(canonicalLocale(locale, languages), product.slug),
    slug: product.slug,
    name: product.name,
    price: formatPrice(price, locale),
    description: product.seo.description ?? product.shortDescription,
    image: sharePreviewImage({ ogImage: product.seo.ogImage, photo: product.images[0] ?? null }),
  };
}
