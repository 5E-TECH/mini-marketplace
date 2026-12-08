import type { Metadata, Viewport } from 'next';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { FeedbackLayer } from '@/components/feedback/FeedbackLayer';
import { AttributionCapture } from '@/components/layout/AttributionCapture';
import { getMessages, getT, isLocale } from '@/i18n';
import { I18nProvider } from '@/i18n/provider';
import { localeAlternates, siteUrl } from '@/lib/site-url';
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
  return {
    metadataBase: new URL(siteUrl()),
    title: { default: t('meta.defaultTitle'), template: `%s — ${t('meta.siteName')}` },
    description: t('meta.description'),
    alternates: localeAlternates(locale),
    openGraph: { siteName: t('meta.siteName'), locale: locale === 'ru' ? 'ru_RU' : 'uz_UZ', type: 'website' },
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
        <I18nProvider locale={locale} messages={getMessages(locale)}>
          {children}
          <FeedbackLayer />
        </I18nProvider>
        <AttributionCapture />
      </body>
    </html>
  );
}
