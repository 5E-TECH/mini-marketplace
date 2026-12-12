import { cache } from 'react';
import type { Locale } from '@/i18n/config';
import { apiFetch } from './client';
import { NOT_FOUND_REVALIDATE } from './site';
import type { CatalogQuery, MenuCategory, ProductList, PromotionsList } from './types';

/** API bir sahifada ko'pi bilan shuncha mahsulot beradi (`pageSize` 1–60) */
export const CATALOG_MAX_PAGE_SIZE = 60;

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

/** `getMenuCategories` — 60 s keshdan; faqat mos yo'li yo'q manzil 404 i qobig'i uchun (`NOT_FOUND_REVALIDATE`) */
export const getCachedMenuCategories = cache(async (locale: Locale): Promise<MenuCategory[]> => {
  const { items } = await apiFetch<{ items: MenuCategory[] }>('/catalog/categories', {
    locale,
    next: { revalidate: NOT_FOUND_REVALIDATE },
  });
  return items;
});

/** `getPromotions` — 60 s keshdan; faqat mos yo'li yo'q manzil 404 i qobig'i uchun (`NOT_FOUND_REVALIDATE`) */
export const getCachedPromotions = cache((locale: Locale) =>
  apiFetch<PromotionsList>('/catalog/promotions', { locale, next: { revalidate: NOT_FOUND_REVALIDATE } }),
);

/*
 * React `cache` argumentlarni havola bo'yicha solishtiradi: har safar yangi `{ … }` obyekt bilan chaqirilsa,
 * so'rov takrorlanardi. Shuning uchun so'rov parametrlari tartiblangan satrga aylantiriladi.
 */
const fetchProducts = cache((locale: Locale, key: string) =>
  apiFetch<ProductList>('/catalog/products', {
    locale,
    query: Object.fromEntries(JSON.parse(key) as [string, string | number | boolean][]),
    cache: 'no-store',
  }),
);

/**
 * Mahsulotlar ro'yxati (katalog, bosh sahifa bloklari). Faqat `CatalogQuery` kalitlari yuboriladi —
 * API sxemasi qat'iy, ortiqcha kalit 400 beradi. `pageSize` 60 dan oshmaydi.
 */
export function getProducts(locale: Locale, query: CatalogQuery = {}): Promise<ProductList> {
  const normalized: CatalogQuery = {
    ...query,
    ...(query.pageSize !== undefined ? { pageSize: Math.min(query.pageSize, CATALOG_MAX_PAGE_SIZE) } : {}),
  };
  const entries = Object.entries(normalized)
    .filter(([, value]) => value !== undefined && value !== null && value !== '')
    .sort(([a], [b]) => a.localeCompare(b));
  return fetchProducts(locale, JSON.stringify(entries));
}
