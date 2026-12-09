'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { trackMetaEvent } from '@/lib/meta/track';

/**
 * HTML dagi yuklovchi bajarilmagan bo'lsa — o'sha skriptni qo'yadi. Odatda u gidratsiyadan oldin ishlagan bo'ladi;
 * sahifa klientda chizilganda esa (`notFound()` 404 — Next uni `__next_error__` qobig'ida yuboradi, layout klientda
 * chiziladi) React yaratgan `<script>` bajarilmaydi. Yuklovchi takror ishga tushmaydi (`nafisMeta`, `fbq` bor bo'lsa).
 */
function ensureLoader(loader: string) {
  if (window.nafisMeta) return;
  try {
    const script = document.createElement('script');
    script.text = loader;
    document.head.append(script);
  } catch {
    // Skript qo'yib bo'lmadi — hodisalar jim o'tkazib yuboriladi
  }
}

/**
 * Meta `PageView` — har sahifada bir marta (TZ 7.2, META-02 TC1/TC8): birinchi ochilishda va har SPA o'tishida
 * (yo'l o'zgarganda). Pixel + server nusxasi bitta eventId bilan (`trackMetaEvent`). `[locale]` layoutida birinchi
 * bo'lib turadi — PageView sahifadagi boshqa hodisalardan (ViewContent) oldin ketadi.
 *
 * Bir sahifa ichidagi o'zgarishlar yangi sahifa emas: filtr, saralash va qidiruv so'zi (`?…`), `router.refresh()`
 * (aksiya tugaganda) — PageView qayta ketmaydi. React StrictMode effektni ikki marta ishga tushirsa ham bitta.
 * Pixel o'zining pushState kuzatuvini o'chirgan (`fbq.disablePushState`) — dublikat yo'q.
 */
export function MetaPageView({ loader }: { loader: string }) {
  const pathname = usePathname();
  const sentFor = useRef<string | null>(null);

  useEffect(() => {
    ensureLoader(loader);
    if (sentFor.current === pathname) return;
    sentFor.current = pathname;
    trackMetaEvent('PageView');
  }, [pathname, loader]);

  return null;
}
