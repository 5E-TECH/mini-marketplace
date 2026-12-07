'use client';

import { useEffect } from 'react';
import type { PurchaseTracking } from '@/lib/api/orders';
import { trackPurchase } from '@/lib/meta/checkout';

/** Pixel skripti sahifadan keyin yuklanishi mumkin — shuncha kutiladi (10 × 500 ms) */
const PIXEL_WAIT_TRIES = 10;
const PIXEL_WAIT_MS = 500;

interface PurchaseTrackerProps {
  purchase: PurchaseTracking & { alreadySent: boolean };
  orderNumber: number;
}

/**
 * Pixel `Purchase` — rahmat sahifasi birinchi ochilganda bir marta (API `alreadySent: false`), buyurtmaning
 * `eventId` si bilan: server CAPI nusxasi bilan Meta'da bitta hodisa bo'lib birlashadi. Sahifa yangilansa yoki
 * havola qayta ochilsa — yuborilmaydi (`alreadySent: true` va brauzerdagi belgi).
 *
 * `trackPurchase` hodisani bir marta belgilaydi: Pixel hali yuklanmagan paytda chaqirilsa hodisa yo'qolardi — `fbq`
 * paydo bo'lishi 5 soniyagacha kutiladi (reklama bloklovchida — keyin belgilanadi, sahifaga ta'siri yo'q).
 * FE-08 `components/order-page/PurchaseTracker` bilan bir xil xatti-harakat.
 */
export function PurchaseTracker({ purchase, orderNumber }: PurchaseTrackerProps) {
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
