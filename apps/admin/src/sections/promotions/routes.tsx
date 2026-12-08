import type { RouteObject } from 'react-router';

/** Bo'lim ichidagi sahifalar (index — bo'limning bosh sahifasi). Yangi sahifa shu ro'yxatga qo'shiladi. */
export const routes: RouteObject[] = [
  { index: true, lazy: async () => ({ Component: (await import('./PromotionsPage')).default }) },
];
