import type { MetadataRoute } from 'next';
import { LOCALES } from '@/i18n/config';
import { isIndexingEnabled } from '@/lib/seo/indexing';
import { siteUrl } from '@/lib/site-url';

// SITE_INDEXING so'rov paytida o'qiladi (build paytidagi qiymat robots.txt ga yozilib qolmasin)
export const dynamic = 'force-dynamic';

/**
 * robots.txt. Production (`SITE_INDEXING=true`): hamma sahifa ochiq, faqat shaxsiy va cheksiz sahifalar yopiq —
 * savat va rahmat sahifasi, ichki qidiruv natijalari, UI-kit, buyurtmadan keyingi sahifa; sitemap manzili.
 * Staging va boshqa muhit: `Disallow: /` — sayt indekslanmaydi.
 */
export default function robots(): MetadataRoute.Robots {
  if (!isIndexingEnabled()) return { rules: { userAgent: '*', disallow: '/' } };
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: [
        ...LOCALES.flatMap((locale) => [`/${locale}/cart`, `/${locale}/search`, `/${locale}/ui-kit`]),
        '/*/order/*/success',
      ],
    },
    sitemap: `${siteUrl()}/sitemap.xml`,
  };
}
