'use client';

import { useEffect } from 'react';
import type { ThankYou } from '@/lib/api/orders';
import { trackPurchase } from '@/lib/meta/checkout';

/** Pixel skripti sahifadan keyin yuklanishi mumkin — shuncha kutiladi (10 × 500 ms) */
const PIXEL_WAIT_TRIES = 10;
const PIXEL_WAIT_MS = 500;

/**
 * Rahmat sahifasi ochilganda Meta `Purchase` (Pixel) — faqat birinchi ochilishda (`alreadySent === false`); sahifa
 * yangilansa API `true` beradi va hodisa qayta ketmaydi (FE-08 TC6). Orqaga/Oldinga takrorini `trackPurchase` ning
 * belgisi to'xtatadi.
 *
 * `trackPurchase` hodisani bir marta belgilaydi: Pixel hali yuklanmagan paytda chaqirilsa, hodisa yo'qolardi — shuning
 * uchun `fbq` paydo bo'lishi kutiladi (reklama bloklovchida — 5 soniyadan keyin belgilanadi, sahifaga ta'sir yo'q).
 */
export function PurchaseTracker({ purchase, orderNumber }: { purchase: ThankYou['purchase']; orderNumber: number }) {
  useEffect(() => {
    if (purchase.alreadySent) return;
    let tries = 0;
    let timer: number | undefined;
    const run = () => {
      if (window.fbq || tries >= PIXEL_WAIT_TRIES) {
        trackPurchase(purchase, orderNumber);
        return;
      }
      tries += 1;
      timer = window.setTimeout(run, PIXEL_WAIT_MS);
    };
    run();
    return () => window.clearTimeout(timer);
  }, [purchase, orderNumber]);
  return null;
}
