import type { Metadata, Viewport } from 'next';
import { FeedbackLayer } from '@/components/feedback/FeedbackLayer';
import { AttributionCapture } from '@/components/layout/AttributionCapture';
import { SiteShell } from '@/components/layout/SiteShell';
import { MetaPixel } from '@/components/meta/MetaPixel';
import { NotFoundContent, NotFoundView } from '@/components/pages/NotFoundView';
import { getMessages, getT } from '@/i18n';
import { I18nProvider } from '@/i18n/provider';
import { getCachedSiteConfig } from '@/lib/api/site';
import { requestLocale } from '@/lib/request-locale';
import { robotsFor } from '@/lib/seo/indexing';
import { siteMetadata } from '@/lib/seo/metadata';
import { inter, manrope } from './fonts';
import { siteViewport } from './viewport';
import './globals.css';

/*
 * Hech qaysi yo'lga mos kelmagan manzil (/uz/yoq-sahifa, /uz/en, /foo.png): to'liq server render, 404 kodi.
 * Ildiz layout `[locale]` ichida bo'lgani uchun Next uni bu yerda chiza olmaydi — sahifa o'z <html> ini beradi.
 * Til: proxy qo'ygan sarlavha (/ru/… → ruscha), bo'lmasa eslab qolingan til, bo'lmasa o'zbekcha.
 *
 * Qobiq — sayt sahifalaridagi bilan bir xil (`SiteShell`, Desktop404): sarlavha (kategoriyalar, qidiruv, til, savat),
 * footer va suzuvchi aloqa tugmasi — reklamadagi eskirgan havoladan kelgan mijoz shu yerdan davom etadi (FE-02).
 * `[locale]/layout.tsx` dagidek Meta Pixel (PageView + server nusxasi — META-02 TC1) va reklama manbasini eslab qolish
 * (fbclid, utm) ham bor. Sozlamalarni olib bo'lmasa (API ishlamayapti) ham 404 chiqadi — logotip va til bilan.
 * Mazmuni (qidiruv, «Hozir aksiyada») — `NotFoundContent`.
 *
 * Qobiq ma'lumoti (sozlamalar, kategoriyalar, aksiyalar) va Pixel ID — 60 s keshdan (`cached`): har qanday noma'lum
 * manzil (bot tekshiruvlari: /wp-login.php, /.env) API ga so'rov yubormaydi, «Hozir aksiyada» kabi.
 */

export const viewport: Viewport = siteViewport;

/**
 * Ildiz layout bu yerda yo'q — uning metadata'si (tavsif, ulashish rasmi, fb:app_id) shu yerda: `notFound()` bergan
 * sayt sahifasidagi 404 bilan bir xil (proxy yo'q slug'li sahifani ham shu yerga yuboradi). Kanonik/hreflang yo'q.
 */
export async function generateMetadata(): Promise<Metadata> {
  const locale = await requestLocale();
  const t = getT(locale);
  return {
    ...siteMetadata(locale),
    title: `${t('notFound.title')} — ${t('meta.siteName')}`,
    robots: robotsFor('noindex'),
  };
}

export default async function GlobalNotFound() {
  const locale = await requestLocale();
  const t = getT(locale);
  // So'rov qobiq va Pixel bilan umumiy (React `cache`) — ikkinchi marta API ga bormaydi
  const withShell = await getCachedSiteConfig(locale).then(
    () => true,
    (error: unknown) => {
      console.error('[404] Sozlamalar olinmadi — oddiy sarlavha bilan:', error);
      return false;
    },
  );
  return (
    <html lang={locale} className={`${inter.variable} ${manrope.variable}`}>
      <body className="flex min-h-dvh flex-col">
        {/* Meta Pixel (META-02): yuklovchi gidratsiyadan oldin, PageView boshqa hodisalardan oldin */}
        <MetaPixel locale={locale} cached />
        <I18nProvider locale={locale} messages={getMessages(locale)}>
          {withShell ? (
            <SiteShell locale={locale} cached>
              <NotFoundContent locale={locale} t={t} />
            </SiteShell>
          ) : (
            <NotFoundView locale={locale} t={t} />
          )}
          <FeedbackLayer />
        </I18nProvider>
        <AttributionCapture />
      </body>
    </html>
  );
}
