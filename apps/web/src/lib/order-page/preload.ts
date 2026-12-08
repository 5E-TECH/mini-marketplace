import { preconnect, preload } from 'react-dom';
import type { ProductPhoto } from '@/lib/api/types';
import { GALLERY_MAIN_SIZES } from '@/lib/product';

/**
 * Birinchi rasm — buyurtma sahifasining LCP (reklamadan kelgan mijoz birinchi shuni ko'radi): `<head>` da preload va
 * media serveriga oldindan ulanish. Mahsulot sahifasidagi (FE-07) bilan bir xil: AVIF varianti, galereyadagi
 * `srcset`/`sizes` bilan aynan bir xil — brauzer bitta nusxani yuklaydi; AVIF ni bilmaydigan brauzer `type` ni
 * ko'rib preload'ni o'tkazib yuboradi.
 */
export function preloadMainImage(image: ProductPhoto | undefined): void {
  if (!image) return;
  try {
    preconnect(new URL(image.url).origin);
  } catch {
    // Nisbiy yoki buzuq manzil — ulanish shart emas
  }
  const source = image.sources.find((item) => item.type === 'image/avif') ?? image.sources[0];
  if (source) {
    preload(image.url, {
      as: 'image',
      fetchPriority: 'high',
      imageSrcSet: source.srcset,
      imageSizes: GALLERY_MAIN_SIZES,
      type: source.type,
    });
  } else {
    preload(image.url, { as: 'image', fetchPriority: 'high' });
  }
}
