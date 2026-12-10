import type { RouteObject } from 'react-router';

const pageEditor = async () => ({ Component: (await import('./PageEditorPage')).default });

/** Bo'lim ichidagi sahifalar (index — bo'limning bosh sahifasi). Yangi sahifa shu ro'yxatga qo'shiladi. */
export const routes: RouteObject[] = [
  { index: true, lazy: async () => ({ Component: (await import('./PagesPage')).default }) },
  // Qo'shish va tahrirlash (ADM-11)
  { path: 'new', lazy: pageEditor },
  { path: ':id', lazy: pageEditor },
];
