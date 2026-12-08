import type { RouteObject } from 'react-router';
import type { AdminRole } from '@/api/types';
import { ADMIN_ONLY, ALL_ROLES, canAccess } from '@/auth/roles';
import {
  BannersIcon,
  CategoriesIcon,
  DashboardIcon,
  LinksIcon,
  LogIcon,
  OrdersIcon,
  PagesIcon,
  ProductsIcon,
  PromotionsIcon,
  SettingsIcon,
  type IconComponent,
} from '@/components/icons';
import { routes as adLinksRoutes } from '@/sections/ad-links/routes';
import { routes as bannersRoutes } from '@/sections/banners/routes';
import { routes as categoriesRoutes } from '@/sections/categories/routes';
import { routes as dashboardRoutes } from '@/sections/dashboard/routes';
import { routes as ordersRoutes } from '@/sections/orders/routes';
import { routes as pagesRoutes } from '@/sections/pages/routes';
import { routes as productsRoutes } from '@/sections/products/routes';
import { routes as promotionsRoutes } from '@/sections/promotions/routes';
import { auditLogRoutes } from '@/sections/settings/audit-log.routes';
import { routes as settingsRoutes } from '@/sections/settings/routes';

export type SectionKey =
  | 'dashboard'
  | 'products'
  | 'categories'
  | 'promotions'
  | 'orders'
  | 'banners'
  | 'pages'
  | 'adLinks'
  | 'settings'
  | 'auditLog';

export interface Section {
  key: SectionKey;
  /** Manzil; bo'lim ichidagi sahifalar shu yo'l ostida (`routes`) */
  path: string;
  /** Menyudagi nom va sahifa sarlavhasi */
  title: string;
  icon: IconComponent;
  /** Kimga ochiq. API ham shu rollarni tekshiradi (apps/api `@Roles`) */
  roles: readonly AdminRole[];
  /** Bo'lim sahifalari — har bo'lim o'z papkasida: src/sections/<bo'lim>/routes.tsx */
  routes: RouteObject[];
}

/**
 * Admin panel bo'limlari — menyu, pastki menyu, «Yana» va marshrutlar shu ro'yxatdan quriladi.
 * Menejer: dashboard, mahsulotlar, aksiyalar, buyurtmalar (TZ 6-bo'lim).
 */
export const SECTIONS: Readonly<Record<SectionKey, Section>> = {
  dashboard: {
    key: 'dashboard',
    path: '/',
    title: 'Dashboard',
    icon: DashboardIcon,
    roles: ALL_ROLES,
    routes: dashboardRoutes,
  },
  products: {
    key: 'products',
    path: '/products',
    title: 'Mahsulotlar',
    icon: ProductsIcon,
    roles: ALL_ROLES,
    routes: productsRoutes,
  },
  categories: {
    key: 'categories',
    path: '/categories',
    title: 'Kategoriyalar',
    icon: CategoriesIcon,
    roles: ADMIN_ONLY,
    routes: categoriesRoutes,
  },
  promotions: {
    key: 'promotions',
    path: '/promotions',
    title: 'Aksiyalar',
    icon: PromotionsIcon,
    roles: ALL_ROLES,
    routes: promotionsRoutes,
  },
  orders: {
    key: 'orders',
    path: '/orders',
    title: 'Buyurtmalar',
    icon: OrdersIcon,
    roles: ALL_ROLES,
    routes: ordersRoutes,
  },
  banners: {
    key: 'banners',
    path: '/banners',
    title: 'Bannerlar',
    icon: BannersIcon,
    roles: ADMIN_ONLY,
    routes: bannersRoutes,
  },
  pages: { key: 'pages', path: '/pages', title: 'Sahifalar', icon: PagesIcon, roles: ADMIN_ONLY, routes: pagesRoutes },
  adLinks: {
    key: 'adLinks',
    path: '/ad-links',
    title: 'Reklama havolalari',
    icon: LinksIcon,
    roles: ADMIN_ONLY,
    routes: adLinksRoutes,
  },
  settings: {
    key: 'settings',
    path: '/settings',
    title: 'Sozlamalar',
    icon: SettingsIcon,
    roles: ADMIN_ONLY,
    routes: settingsRoutes,
  },
  auditLog: {
    key: 'auditLog',
    path: '/settings/log',
    title: 'Harakatlar jurnali',
    icon: LogIcon,
    roles: ADMIN_ONLY,
    routes: auditLogRoutes,
  },
};

/** Yon menyu (maket: AdminSidebar) — 9 bo'lim */
export const SIDEBAR: readonly SectionKey[] = [
  'dashboard',
  'products',
  'categories',
  'promotions',
  'orders',
  'banners',
  'pages',
  'adLinks',
  'settings',
];

/** Telefonda pastki menyu (to'rtinchisi — «Yana») */
export const MOBILE_TABS: readonly SectionKey[] = ['dashboard', 'orders', 'products'];

/** «Yana» ro'yxati (maket: AdminMobileMore) */
export const MORE_MENU: readonly SectionKey[] = [
  'promotions',
  'categories',
  'banners',
  'pages',
  'adLinks',
  'settings',
  'auditLog',
];

/** Ro'yxatdagi bo'limlardan shu rolga ochiqlari (tartib saqlanadi) */
export function sectionsFor(role: AdminRole, keys: readonly SectionKey[]): Section[] {
  return keys.map((key) => SECTIONS[key]).filter((section) => canAccess(role, section.roles));
}
