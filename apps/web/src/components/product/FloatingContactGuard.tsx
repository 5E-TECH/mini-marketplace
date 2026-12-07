'use client';

import { useEffect, useRef, type ReactNode } from 'react';

/**
 * Suzuvchi tugmani pastga, ekrandan tashqariga suradigan `--floating-offset` (tugma: 24 px + safe area + offset;
 * 56 px tugma va soyasi butunlay yashiringuncha).
 */
export const FLOATING_HIDDEN = 'calc(-120px - env(safe-area-inset-bottom))';

/**
 * Xarid tugmalari ekranda turganda suzuvchi «Telegramda yozish» tugmasi (FE-02 `FloatingContact`) yashiriladi:
 * 390×844 da u miqdor «+» va «Savatga qo'shish» ustiga tushadi, Telegram va qo'ng'iroq tugmalari esa shu blokning
 * o'zida bor. Blok ko'rinmay qolsa (tavsifni o'qiyotganda) — tugma qaytadi.
 *
 * Mavjud `--floating-offset` mexanizmi ishlatiladi (`FloatingOffset` kabi), tugma `bottom` animatsiyasi bilan
 * pastga sirg'anadi. Boshlang'ich holat CSS da (serverdan) — gidratsiyagacha ham tugmani yopmaydi; JS siz tugma
 * chiqmaydi (blokdagi tugmalar yetarli).
 */
export function FloatingContactGuard({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = ref.current;
    if (!element || typeof IntersectionObserver === 'undefined') return;
    const style = document.documentElement.style;
    const observer = new IntersectionObserver(([entry]) => {
      style.setProperty('--floating-offset', entry?.isIntersecting ? FLOATING_HIDDEN : '0px');
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
      style.removeProperty('--floating-offset');
    };
  }, []);

  return (
    <div ref={ref}>
      <style>{`:root{--floating-offset:${FLOATING_HIDDEN}}`}</style>
      {children}
    </div>
  );
}
