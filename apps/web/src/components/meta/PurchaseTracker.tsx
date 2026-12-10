'use client';

import { useEffect } from 'react';
import type { ThankYou } from '@/lib/api/orders';
import { trackPurchase } from '@/lib/meta/checkout';
import { metaEnabled } from '@/lib/meta/track';

/** `fbq` hali yo'q bo'lsa — shuncha kutiladi (10 × 500 ms) */
const PIXEL_WAIT_TRIES = 10;
const PIXEL_WAIT_MS = 500;

/** `fbq` bormi. Bloklovchi `fbq` ni o'qishni taqiqlasa (o'qishda xato) — kutilmaydi, `trackPurchase` xatoni o'zi ushlaydi */
function pixelReady(): boolean {
  try {
    return Boolean(window.fbq);
  } catch {
    return true;
  }
}

interface PurchaseTrackerProps {
  purchase: ThankYou['purchase'];
  orderNumber: number;
}

/**
 * Pixel `Purchase` — rahmat sahifasi (savat FE-10 va buyurtma sahifasi FE-08) birinchi ochilganda bir marta (API `alreadySent: false`), buyurtmaning
 * `eventId` si bilan: server CAPI nusxasi bilan Meta'da bitta hodisa bo'lib birlashadi. Sahifa yangilansa yoki
 * havola qayta ochilsa — yuborilmaydi (`alreadySent: true` va brauzerdagi belgi).
 *
 * `trackPurchase` hodisani bir marta belgilaydi. `fbq` navbatini yuklovchi (`MetaPixel`) HTML da gidratsiyadan oldin
 * yaratadi — odatda darhol yuboriladi; `fbq` yo'q bo'lsa (bloklovchi uni o'chirib qo'ygan) 5 soniyagacha kutiladi,
 * keyin belgilanadi — sahifaga ta'siri yo'q.
 */
export function PurchaseTracker({ purchase, orderNumber }: PurchaseTrackerProps) {
  useEffect(() => {
    // Meta o'chiq (Pixel ID yo'q, staging) — kutilmaydi ham
    if (purchase.alreadySent || !metaEnabled()) return;
    let tries = 0;
    let timer: number | undefined;
    const run = () => {
      if (pixelReady() || tries >= PIXEL_WAIT_TRIES) {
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
