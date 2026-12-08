import type { RouteObject } from 'react-router';

/** Bo'lim ichidagi sahifalar (index — bo'limning bosh sahifasi). Yangi sahifa shu ro'yxatga qo'shiladi. */
export const routes: RouteObject[] = [
  { index: true, lazy: async () => ({ Component: (await import('./ProductsPage')).default }) },
  // Qo'shish va tahrirlash formasi — ADM-05 (hozircha vaqtinchalik sahifa)
  { path: 'new', lazy: async () => ({ Component: (await import('./ProductEditPage')).default }) },
  { path: ':id', lazy: async () => ({ Component: (await import('./ProductEditPage')).default }) },
];
