'use client';

import { useEffect } from 'react';
import { rememberViewed, type ViewedInput } from '@/lib/viewed/store';

/**
 * Mahsulot sahifasi ochilganda «Siz koʻrgan mahsulotlar» ro'yxatiga yozadi (bo'sh savatda ko'rinadi). Faqat
 * brauzerda; ko'rinmaydi. Narx o'zgarsa (aksiya tugab sahifa yangilansa) — yozuv ham yangilanadi. Nom — sahifa
 * tilida (`locale`): boshqa tildagi nom saqlanadi.
 */
export function RememberViewed({ product }: { product: ViewedInput }) {
  const { productId, slug, name, locale, price, salePrice, saleEndsAt, image } = product;
  useEffect(() => {
    rememberViewed({ productId, slug, name, locale, price, salePrice, saleEndsAt, image });
  }, [productId, slug, name, locale, price, salePrice, saleEndsAt, image]);
  return null;
}
