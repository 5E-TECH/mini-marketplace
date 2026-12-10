import type { Metadata, Viewport } from 'next';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { FeedbackLayer } from '@/components/feedback/FeedbackLayer';
import { AttributionCapture } from '@/components/layout/AttributionCapture';
import { SiteHistory } from '@/components/layout/SiteHistory';
import { MetaPixel } from '@/components/meta/MetaPixel';
import { getMessages, getT, isLocale } from '@/i18n';
import { I18nProvider } from '@/i18n/provider';
import { robotsFor } from '@/lib/seo/indexing';
import { ogLocale } from '@/lib/seo/metadata';
import { defaultOgImage, metaAppId } from '@/lib/seo/open-graph';
import { siteUrl } from '@/lib/site-url';
import { inter, manrope } from '../fonts';
import '../globals.css';

/*
 * generateStaticParams ataylab yo'q: sahifalar build paytida emas, so'rov kelganda SSR qilinadi.
 * Aks holda build API ga bog'lanib qoladi (CI va Docker build'da API yo'q).
 * Header/footer ma'lumotlari har so'rovda API dan olinadi (`no-store`, lib/api/site.ts) — admin o'zgarishi darhol ko'rinadi.
 */
type Params = Promise<{ locale: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = getT(locale);
  const robots = robotsFor();
  const appId = metaAppId();
  // Kanonik va hreflang bu yerda yo'q: har sahifa o'zinikini beradi (`lib/seo` → `pageMetadata`). Layout'da bo'lsa,
  // ularni bermagan sahifa (qidiruv, 404, rahmat) bosh sahifaning kanonik/hreflang'ini meros olardi.
  return {
    metadataBase: new URL(siteUrl()),
    title: { default: t('meta.defaultTitle'), template: `%s — ${t('meta.siteName')}` },
    description: t('meta.description'),
    // Standart ulashish rasmi (logotip, 1200×630) — o'z openGraph'ini bermagan sahifalar uchun
    openGraph: {
      siteName: t('meta.siteName'),
      locale: ogLocale(locale),
      type: 'website',
      images: [defaultOgImage(locale)],
    },
    // fb:app_id (META_APP_ID) — sahifalar bermaydi, hammasi shu yerdan meros oladi
    ...(appId ? { facebook: { appId } } : {}),
    // Staging va lokal muhit (SITE_INDEXING yoqilmagan) — hamma sahifa, 404 va xato sahifasi ham noindex
    ...(robots ? { robots } : {}),
  };
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: 'white',
};

export default async function LocaleLayout({ children, params }: { children: ReactNode; params: Params }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return (
    <html lang={locale} className={`${inter.variable} ${manrope.variable}`}>
      <body className="flex min-h-dvh flex-col">
        {/* Meta Pixel (META-02): yuklovchi gidratsiyadan oldin, PageView boshqa hodisalardan oldin */}
        <MetaPixel locale={locale} />
        <I18nProvider locale={locale} messages={getMessages(locale)}>
          {children}
          <FeedbackLayer />
        </I18nProvider>
        <AttributionCapture />
        {/* Savatdagi «←» kelgan sahifaga qaytsin: tarix yozuvlariga ichki o'tish belgisi */}
        <SiteHistory />
      </body>
    </html>
  );
}
