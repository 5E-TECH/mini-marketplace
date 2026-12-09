import { useSyncExternalStore } from 'react';

function subscribe(onChange: () => void) {
  const viewport = window.visualViewport;
  if (!viewport) return () => {};
  viewport.addEventListener('resize', onChange);
  viewport.addEventListener('scroll', onChange);
  return () => {
    viewport.removeEventListener('resize', onChange);
    viewport.removeEventListener('scroll', onChange);
  };
}

function snapshot(): number {
  const viewport = window.visualViewport;
  if (!viewport) return 0;
  const hidden = window.innerHeight - viewport.height - viewport.offsetTop;
  // Manzil satri yashirinishi kabi kichik o'zgarishlar — klaviatura emas
  return hidden > 80 ? Math.round(hidden) : 0;
}

/**
 * Telefonda ochiq klaviatura balandligi (px): `visualViewport` — sahifaning ko'rinadigan qismi. Klaviatura yopiq,
 * kompyuter yoki `active` emas — 0. Asboblar paneli shu balandlikda (klaviatura ustida) turadi.
 */
export function useKeyboardInset(active: boolean): number {
  const inset = useSyncExternalStore(subscribe, snapshot, () => 0);
  return active ? inset : 0;
}
