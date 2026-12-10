import type { RouteObject } from 'react-router';

const productForm = async () => ({ Component: (await import('./form/ProductFormPage')).default });

/** Bo'lim ichidagi sahifalar (index — bo'limning bosh sahifasi). Yangi sahifa shu ro'yxatga qo'shiladi. */
export const routes: RouteObject[] = [
  { index: true, lazy: async () => ({ Component: (await import('./ProductsPage')).default }) },
  // Qo'shish va tahrirlash formasi (ADM-05)
  { path: 'new', lazy: productForm },
  { path: ':id', lazy: productForm },
];
