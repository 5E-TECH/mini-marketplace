import type { Metadata } from 'next';
import { NotFoundView } from '@/components/pages/NotFoundView';
import { getMessages, getT } from '@/i18n';
import { I18nProvider } from '@/i18n/provider';
import { requestLocale } from '@/lib/request-locale';
import { inter, manrope } from './fonts';
import './globals.css';

/*
 * Hech qaysi yo'lga mos kelmagan manzil (/uz/yoq-sahifa, /uz/en, /foo.png): to'liq server render, 404 kodi.
 * Ildiz layout `[locale]` ichida bo'lgani uchun Next uni bu yerda chiza olmaydi — sahifa o'z <html> ini beradi.
 * Til: proxy qo'ygan sarlavha (/ru/… → ruscha), bo'lmasa eslab qolingan til, bo'lmasa o'zbekcha.
 * Mazmuni (qidiruv, «Hozir aksiyada») — `NotFoundView`.
 */

export async function generateMetadata(): Promise<Metadata> {
  const t = getT(await requestLocale());
  return {
    title: `${t('notFound.title')} — ${t('meta.siteName')}`,
    robots: { index: false, follow: true },
  };
}

export default async function GlobalNotFound() {
  const locale = await requestLocale();
  return (
    <html lang={locale} className={`${inter.variable} ${manrope.variable}`}>
      <body className="flex min-h-dvh flex-col">
        <I18nProvider locale={locale} messages={getMessages(locale)}>
          <NotFoundView locale={locale} t={getT(locale)} />
        </I18nProvider>
      </body>
    </html>
  );
}
