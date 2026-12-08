import type { Locale } from '@/i18n/config';
import type { ProductDetail } from '@/lib/api/types';
import { formatPrice } from '@/lib/format';
import { productUrl } from '@/lib/product';
import { sharePreviewImage } from './links';

/** «Ulashish» oynasi uchun mahsulot (server sahifadan client oynaga — faqat kerakli maydonlar) */
export interface ShareProductData {
  /** Kanonik havola: `NEXT_PUBLIC_SITE_URL` + `/uz/product/<slug>` (utm'siz) */
  url: string;
  slug: string;
  name: string;
  /** Hozirgi narx, formatlangan: «189 000 soʻm» */
  price: string;
  description: string | null;
  image: string | null;
}

export function shareProduct(
  product: Pick<ProductDetail, 'slug' | 'name' | 'shortDescription' | 'seo' | 'images'>,
  locale: Locale,
  price: number,
): ShareProductData {
  return {
    url: productUrl(locale, product.slug),
    slug: product.slug,
    name: product.name,
    price: formatPrice(price, locale),
    description: product.seo.description ?? product.shortDescription,
    image: sharePreviewImage({ ogImage: product.seo.ogImage, photo: product.images[0] ?? null }),
  };
}
