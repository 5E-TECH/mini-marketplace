import { cache } from 'react';
import type { Locale } from '@/i18n/config';
import { apiFetch } from './client';
import type { MenuCategory, PromotionsList } from './types';

/**
 * Menyu daraxti: ko'rinadigan kategoriyalar admin tartibida, mahsulotlar soni bilan.
 * Bo'sh kategoriya API'da chiqmaydi. `no-store` — sabab `getSiteConfig` izohida (site.ts).
 */
export const getMenuCategories = cache(async (locale: Locale): Promise<MenuCategory[]> => {
  const { items } = await apiFetch<{ items: MenuCategory[] }>('/catalog/categories', {
    locale,
    cache: 'no-store',
  });
  return items;
});

/** Faol va «Tez orada» aksiyalar (menyudagi «Aksiyalar» kartasi, aksiyalar sahifasi) */
export const getPromotions = cache((locale: Locale) =>
  apiFetch<PromotionsList>('/catalog/promotions', { locale, cache: 'no-store' }),
);
