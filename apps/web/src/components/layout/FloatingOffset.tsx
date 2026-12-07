'use client';

import { useEffect } from 'react';

/**
 * Pastida qotib turadigan panel bor sahifalar uchun (mahsulot, savat, buyurtma): suzuvchi tugmani panel
 * balandligicha yuqoriga ko'taradi. Sahifadan chiqilganda o'z joyiga qaytadi.
 *
 * @example <FloatingOffset px={76} />
 */
export function FloatingOffset({ px }: { px: number }) {
  useEffect(() => {
    const style = document.documentElement.style;
    style.setProperty('--floating-offset', `${px}px`);
    return () => {
      style.removeProperty('--floating-offset');
    };
  }, [px]);
  return null;
}
