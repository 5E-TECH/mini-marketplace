'use client';

import { useEffect } from 'react';

/**
 * Oyna ochiq paytda orqadagi sahifa surilmaydi (MobileMenu bilan bir xil usul). `overflow: hidden` iOS
 * Safari'da yetmaydi — body joyida qotiriladi va yopilganda o'sha scroll joyiga qaytariladi. Faqat shu yerda
 * qo'yilgan xususiyatlar qaytariladi (boshqa kod yozgan inline uslublar saqlanadi).
 */
export function useBodyScrollLock(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const { documentElement: html, body } = document;
    const y = window.scrollY;
    const previousHtml = html.style.overflow;
    const { position, top, left, right } = body.style;
    html.style.overflow = 'hidden';
    Object.assign(body.style, { position: 'fixed', top: `-${y}px`, left: '0', right: '0' });
    return () => {
      html.style.overflow = previousHtml;
      Object.assign(body.style, { position, top, left, right });
      window.scrollTo(0, y);
    };
  }, [active]);
}
