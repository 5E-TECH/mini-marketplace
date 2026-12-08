import { useSyncExternalStore } from 'react';

/** Telefon/planshet ko'rinishi: pastki menyu va tepada qora sarlavha (≤ 899 px) */
export const MOBILE_QUERY = '(max-width: 899px)';

export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia(query);
      list.addEventListener('change', onChange);
      return () => list.removeEventListener('change', onChange);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/** Sensorli ekran (planshet ham) — bosiladigan joylar ≥ 44 px */
export const TOUCH_QUERY = '(pointer: coarse)';
export const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

export const useIsMobile = () => useMediaQuery(MOBILE_QUERY);
