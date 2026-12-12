'use client';

import { Suspense, useState, useSyncExternalStore, type ReactNode } from 'react';

const subscribe = () => () => {};

/**
 * Sahifa mazmuni uchun `Suspense` — faqat sayt ichidagi o'tishda (FE-13, FE-03 C: sekin yuklanishda skeleton).
 *
 * Birinchi ochilishda (server render va uning gidratsiyasi) chegara yo'q: mazmun HTML ning o'zida keladi va
 * JavaScript'siz ham ko'rinadi (FE-01 TC2), qidiruv tizimlari ham shuni oladi. Oddiy `Suspense` bilan React hatto
 * tayyor bo'lgan katta mazmunni ham (≈ 12.8 KB dan oshsa) yashirin `<div hidden id="S:0">` ga chiqaradi, o'rnida
 * skeleton qoladi — uni faqat JavaScript almashtiradi.
 *
 * Holat bir marta — komponent paydo bo'lganda tanlanadi va keyin o'zgarmaydi: gidratsiya qilingan nusxa chegarasiz
 * qoladi (filtr, saralash, `router.refresh()` da daraxt tuzilishi o'zgarmaydi — mazmun qayta yaratilmaydi, fokus
 * va holat saqlanadi, eski natija kutish paytida xira turadi). Klientda yangi paydo bo'lgan nusxa (boshqa sahifadan
 * o'tish, yangi qidiruv so'zi — `key`) — `Suspense` bilan: ma'lumot kelguncha skeleton.
 */
export function NavSuspense({ fallback, children }: { fallback: ReactNode; children: ReactNode }) {
  // Server render va gidratsiya — true (`getServerSnapshot`), klientda yangi chizilganda — false
  const hydrating = useSyncExternalStore(
    subscribe,
    () => false,
    () => true,
  );
  const [inline] = useState(hydrating);
  return inline ? children : <Suspense fallback={fallback}>{children}</Suspense>;
}
