'use client';

import { useEffect } from 'react';
import { rememberViewed, type ViewedProduct } from '@/lib/viewed/store';

/**
 * Mahsulot sahifasi ochilganda «Siz koʻrgan mahsulotlar» ro'yxatiga yozadi (bo'sh savatda ko'rinadi). Faqat
 * brauzerda; ko'rinmaydi. Narx o'zgarsa (aksiya tugab sahifa yangilansa) — yozuv ham yangilanadi.
 */
export function RememberViewed({ product }: { product: Omit<ViewedProduct, 'viewedAt'> }) {
  const { productId, slug, name, price, salePrice, saleEndsAt, image } = product;
  useEffect(() => {
    rememberViewed({ productId, slug, name, price, salePrice, saleEndsAt, image });
  }, [productId, slug, name, price, salePrice, saleEndsAt, image]);
  return null;
}
