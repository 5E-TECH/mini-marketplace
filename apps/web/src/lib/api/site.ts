import { cache } from 'react';
import type { Locale } from '@/i18n/config';
import { apiFetch } from './client';
import type { SiteConfig } from './types';

/** Header/footer sozlamalari. API 60 s keshlaydi, sayt ham 60 s saqlaydi; bitta so'rov ichida bir marta olinadi. */
export const getSiteConfig = cache((locale: Locale) =>
  apiFetch<SiteConfig>('/site/config', { locale, next: { revalidate: 60, tags: ['site-config'] } }),
);
