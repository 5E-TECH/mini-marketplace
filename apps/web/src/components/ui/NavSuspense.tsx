'use client';

import { Suspense, useState, useSyncExternalStore, type ReactNode } from 'react';

const subscribe = () => () => {};

/**
 * Sahifa mazmuni uchun `Suspense` — faqat kerak bo'lganda. Serverda qaysi yo'l tanlanishi — `inlineWhenReady`.
 *
 * Birinchi ochilishda (server render va uning gidratsiyasi) mazmun tayyor bo'lsa chegara yo'q: mazmun HTML ning
 * o'zida keladi va JavaScript'siz ham ko'rinadi (FE-01 TC2), qidiruv tizimlari ham shuni oladi. Oddiy `Suspense`
 * bilan React hatto tayyor bo'lgan katta mazmunni ham (≈ 12.8 KB dan oshsa) yashirin `<div hidden id="S:0">` ga
 * chiqaradi, o'rnida skeleton qoladi — uni faqat JavaScript almashtiradi.
 *
 * `stream` — server mazmunni kutmadi (API sekin yoki xato berdi): birinchi ochilishda ham oddiy `Suspense`. Sarlavha
 * va skeleton darhol keladi, mazmun oqimda (FE-03 C, FE-13 TC2); xato chegara ichida qoladi — klientda
 * `error.tsx` («Qayta urinish») sarlavha va footer bilan chiqadi, oq sahifa emas (FE-01 TC6, FE-13 TC4).
 *
 * Holat bir marta — komponent paydo bo'lganda tanlanadi va keyin o'zgarmaydi: gidratsiya qilingan nusxa o'z
 * tuzilishida qoladi (filtr, saralash, `router.refresh()` da daraxt o'zgarmaydi — mazmun qayta yaratilmaydi, fokus
 * va holat saqlanadi, eski natija kutish paytida joyida turadi). Klientda yangi paydo bo'lgan nusxa (boshqa sahifadan
 * o'tish, yangi qidiruv so'zi — `key`) — `Suspense` bilan: ma'lumot kelguncha skeleton.
 */
export function NavSuspense({
  fallback,
  children,
  stream = false,
}: {
  fallback: ReactNode;
  children: ReactNode;
  stream?: boolean;
}) {
  // Server render va gidratsiya — true (`getServerSnapshot`), klientda yangi chizilganda — false
  const hydrating = useSyncExternalStore(
    subscribe,
    () => false,
    () => true,
  );
  const [inline] = useState(hydrating && !stream);
  return inline ? children : <Suspense fallback={fallback}>{children}</Suspense>;
}
