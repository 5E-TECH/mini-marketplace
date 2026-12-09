import type { RouteObject } from 'react-router';

const form = async () => ({ Component: (await import('./PromotionFormPage')).default });

/** Bo'lim ichidagi sahifalar (index — bo'limning bosh sahifasi). Yangi sahifa shu ro'yxatga qo'shiladi. */
export const routes: RouteObject[] = [
  { index: true, lazy: async () => ({ Component: (await import('./PromotionsPage')).default }) },
  // Yangi aksiya: «Chegirma berish» → ?products=1,2,3 (new-promotion-link.ts), nusxa → ?copy=5
  { path: 'new', lazy: form },
  // Tahrirlash
  { path: ':id', lazy: form },
];
