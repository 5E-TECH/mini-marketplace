'use client';

import { useEffect } from 'react';
import { captureAttribution } from '@/lib/cart/attribution';

/**
 * Reklama manbasi (utm, fbclid) va sessiyaning kirish sahifasi — savatdan beriladigan buyurtma uchun (FE-10,
 * `lib/cart/attribution`). `[locale]` layoutida turadi: do'kon sahifalari ham, sarlavhasiz reklama buyurtma sahifasi
 * (`/order/<slug>`, FE-08) ham yozadi — mijoz reklamadan buyurtma sahifasiga tushib, keyin saytga o'tib savatdan
 * buyurtma bersa ham manba yo'qolmaydi. Sahifa birinchi ochilganda bir marta (layout ichki o'tishlarda qolib ketadi).
 */
export function AttributionCapture() {
  useEffect(() => captureAttribution(), []);
  return null;
}
