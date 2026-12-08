'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

/** Desktop chegarasi (Tailwind `md`) */
const DESKTOP = '(min-width: 900px)';
/** Ekran chetidan oraliq (maket: top 24px) */
const EDGE = 24;

/**
 * Desktopda o'ng ustun (nom, narx, forma) sahifa surilganda ko'rinib turadi (FE-08 TC11). Ustun ekrandan baland
 * bo'lsa (uzun nom, xato xabarlari, 1366×768 ekran) oddiy `top: 24px` uning pastini — «Buyurtma berish» tugmasini —
 * hech qachon ko'rsatmasdi: shunda `top` manfiy qilinadi, ustun pastki cheti bilan yopishadi va tugma doim ko'rinadi.
 * JS siz — oddiy `top: 24px`.
 */
export function StickyAside({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const media = window.matchMedia(DESKTOP);
    const update = () => {
      if (!media.matches) {
        element.style.removeProperty('top');
        return;
      }
      element.style.top = `${Math.min(EDGE, window.innerHeight - element.offsetHeight - EDGE)}px`;
    };
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update);
    observer?.observe(element);
    window.addEventListener('resize', update);
    media.addEventListener('change', update);
    update();
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', update);
      media.removeEventListener('change', update);
    };
  }, []);

  return (
    <div ref={ref} className={cn('md:sticky md:top-6', className)}>
      {children}
    </div>
  );
}
