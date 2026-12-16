import type { Metadata, Viewport } from 'next';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { FeedbackLayer } from '@/components/feedback/FeedbackLayer';
import { AttributionCapture } from '@/components/layout/AttributionCapture';
import { SiteHistory } from '@/components/layout/SiteHistory';
import { MetaPixel } from '@/components/meta/MetaPixel';
import { getMessages, isLocale } from '@/i18n';
import { I18nProvider } from '@/i18n/provider';
import { siteMetadata } from '@/lib/seo/metadata';
import { inter, manrope } from '../fonts';
import { siteViewport } from '../viewport';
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
  // Sarlavha shabloni, tavsif, standart ulashish rasmi, fb:app_id, staging'da noindex (kanonik/hreflang — sahifalarda)
  return siteMetadata(locale);
}

export const viewport: Viewport = siteViewport;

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
