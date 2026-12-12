import type { Viewport } from 'next';

/**
 * Sayt sahifalarining viewport'i: `[locale]/layout.tsx` va mos yo'li yo'q manzil 404 sahifasi
 * (`global-not-found.tsx` — o'z `<html>` i bor) — ikkalasida bir xil. `viewportFit: 'cover'` — iPhone pastki chizig'i
 * (`env(safe-area-inset-*)`) sarlavha, menyu va suzuvchi tugmada hisobga olinadi.
 */
export const siteViewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: 'white',
};
