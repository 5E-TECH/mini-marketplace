'use client';

import { useSyncExternalStore, type ReactNode } from 'react';

const subscribe = () => () => {};

/**
 * Birinchi ekrandan tashqaridagi rasm sahifa chizilgandan (gidratsiyadan) keyin yuklanadi.
 *
 * `loading="lazy"` yetmaydi: brauzer ekrandan 1250–2500 px (sekin tarmoqda ko'proq) oraliqdagi rasmlarni darhol
 * yuklaydi — mahsulot tavsifidagi asl fayllar (muharrir rasmlarida variant yo'q, bir necha MB bo'lishi mumkin) va
 * galereyaning keyingi slaydlari asosiy rasm (LCP) bilan bir vaqtda tarmoqni bo'lishadi.
 * Serverda va gidratsiyada — `<noscript>` (JS siz brauzer o'zi chizadi, JS bilan ichi yuklanmaydi), gidratsiyadan
 * keyin — rasmning o'zi. Sahifa ichida o'tilganda (gidratsiya yo'q) — darhol.
 */
export function DeferredMedia({ children }: { children: ReactNode }) {
  const hydrated = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  return hydrated ? children : <noscript>{children}</noscript>;
}
