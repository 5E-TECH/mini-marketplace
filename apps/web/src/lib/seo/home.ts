import { getT } from '@/i18n';
import type { Locale } from '@/i18n/config';
import { getSiteConfig } from '@/lib/api/site';
import type { SiteConfig } from '@/lib/api/types';

export interface HomeSeo {
  /** Shablonsiz (sayt nomi matnning o'zida) — `<title>` va ko'rinmas `<h1>` */
  title: string;
  description: string;
}

/**
 * Bosh sahifa sozlamalari: layout va `generateMetadata` bilan bitta so'rov (`getSiteConfig` — React `cache`),
 * qo'shimcha so'rov yo'q. API xatosi bosh sahifani yiqitmaydi — `null` (matnlar lug'atdan, hamma til).
 */
export function homeConfig(locale: Locale): Promise<SiteConfig | null> {
  return getSiteConfig(locale).catch(() => null);
}

/**
 * Bosh sahifaning Google sarlavhasi va tavsifi: admin «Sozlamalar» da yozgani (API ruschasi bo'lmasa o'zbekchasini
 * beradi), kiritilmagan, eski API (`seo` yo'q) yoki sozlamalar olinmagan bo'lsa — lug'atdagi.
 */
export function homeSeo(locale: Locale, config: Pick<SiteConfig, 'seo'> | null | undefined): HomeSeo {
  const t = getT(locale);
  return {
    title: config?.seo?.title ?? t('meta.defaultTitle'),
    description: config?.seo?.description ?? t('meta.description'),
  };
}
