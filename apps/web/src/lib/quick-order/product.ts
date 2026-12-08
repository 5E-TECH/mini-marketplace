import type { ProductDetail } from '@/lib/api/types';
import { cartThumbnail } from '@/lib/cart/thumbnail';

/** «Bir klikda» oynasidagi mahsulot qatori uchun (server sahifadan client oynaga — faqat kerakli maydonlar) */
export interface QuickOrderProductData {
  id: number;
  slug: string;
  name: string;
  sku: string;
  /** Chegirmasiz narx */
  basePrice: number;
  /** Kichik rasm (WebP 400w yoki asl fayl) */
  image: string | null;
}

export function quickOrderProduct(
  product: Pick<ProductDetail, 'id' | 'slug' | 'name' | 'sku' | 'price' | 'image' | 'images'>,
): QuickOrderProductData {
  return {
    id: product.id,
    slug: product.slug,
    name: product.name,
    sku: product.sku,
    basePrice: product.price,
    image: cartThumbnail(product.image ?? product.images[0]) ?? null,
  };
}

/**
 * Buyurtma narxi — API buyurtmada oladigani: `salePrice ?? price` (FE-08 buyurtma sahifasi bilan bir xil). Aksiya
 * muddati o'tib API chegirmani hali o'chirmagan oraliqda (≤ 30 s) ham server narxi bilan bir xil — «Narx o'zgardi»
 * ikki marta, qarama-qarshi chiqmaydi.
 */
export function quickOrderPrice(product: Pick<ProductDetail, 'price' | 'salePrice'>): number {
  return product.salePrice ?? product.price;
}
