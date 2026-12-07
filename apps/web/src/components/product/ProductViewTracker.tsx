'use client';

import { useEffect, useRef } from 'react';
import { trackProductView } from '@/lib/analytics/track';
import { trackMetaEvent } from '@/lib/meta/track';

/**
 * Sahifa ochilganda: Meta `ViewContent` (content_ids — mahsulot ID si, katalog feed'idagi bilan bir xil; value —
 * hozirgi narx, UZS) va statistika uchun `POST /track/product-view`. Faqat brauzerda, mahsulot uchun bir marta
 * (React StrictMode qayta ishga tushirsa ham, aksiya tugab sahifa yangilansa ham takrorlanmaydi).
 */
export function ProductViewTracker({ productId, value }: { productId: number; value: number }) {
  const sentFor = useRef<number | null>(null);
  const valueRef = useRef(value);

  useEffect(() => {
    valueRef.current = value;
  }, [value]);

  useEffect(() => {
    if (sentFor.current === productId) return;
    sentFor.current = productId;
    trackMetaEvent('ViewContent', { contentIds: [productId], value: valueRef.current });
    trackProductView(productId);
  }, [productId]);

  return null;
}
