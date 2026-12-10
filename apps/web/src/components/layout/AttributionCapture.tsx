'use client';

import { useEffect } from 'react';
import { captureOnLoad } from '@/lib/analytics/attribution';
import { trackVisit } from '@/lib/analytics/track';

/**
 * Rahmat sahifalari (`/cart/thank-you/<token>`, `/order/<slug>/success?t=<token>`) — voronka oxiri, reklama u yerga
 * olib bormaydi. Yangi tabda birinchi bo'lib ochilsa, token yozilgan manzil sessiyaning kirish sahifasi bo'lib keyingi
 * buyurtmaga yozilmasin.
 */
const THANK_YOU_PAGE = /\/(cart\/thank-you\/[^/]+|order\/[^/]+\/success)\/?$/;

/**
 * Reklama manbasi (utm, fbclid) va sessiyaning kirish sahifasi — savat, «Bir klikda» va buyurtma sahifasi buyurtmalari
 * uchun (META-05, `lib/analytics/attribution`). `[locale]` layoutida turadi: do'kon sahifalari ham, sarlavhasiz reklama
 * buyurtma sahifasi (`/order/<slug>`) ham yozadi — mijoz reklamadan buyurtma sahifasiga tushib, keyin saytga o'tib
 * savatdan buyurtma bersa ham manba yo'qolmaydi. Sahifa birinchi ochilganda bir marta (layout ichki o'tishlarda qolib
 * ketadi; til almashtirishda qayta o'rnatilsa ham manzildagi UTM qayta olinmaydi — `captureOnLoad`). UTM bilan kirish —
 * «Reklama havolalari» jadvalidagi bosish (`POST /track/visit`, faqat brauzerdan).
 */
export function AttributionCapture() {
  useEffect(() => {
    if (THANK_YOU_PAGE.test(window.location.pathname)) return;
    const landed = captureOnLoad();
    if (landed?.landingPath) trackVisit(landed.landingPath, landed.utm);
  }, []);
  return null;
}
