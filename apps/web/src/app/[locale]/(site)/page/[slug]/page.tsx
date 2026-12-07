import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { StaticPageView } from '@/components/static-page/StaticPageView';
import { getT, isLocale, type Locale } from '@/i18n';
import { ApiError } from '@/lib/api/client';
import { getSiteConfig, getSitePage, isPageSlug } from '@/lib/api/site';
import type { SitePage } from '@/lib/api/types';
import { localeAlternates } from '@/lib/site-url';

type Params = Promise<{ locale: string; slug: string }>;

/**
 * Nashr etilgan sahifa; qoralama, o'chirilgan yoki noto'g'ri manzil — null (sahifa 404 beradi).
 * API o'chgan bo'lsa xato yuqoriga ketadi — `[locale]/error.tsx` «Sahifani ochib bo'lmadi» ko'rsatadi.
 */
async function loadPage(locale: Locale, slug: string): Promise<SitePage | null> {
  if (!isPageSlug(slug)) return null;
  try {
    return await getSitePage(locale, slug);
  } catch (error) {
    if (error instanceof ApiError && error.isNotFound) return null;
    throw error;
  }
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale, slug } = await params;
  if (!isLocale(locale)) return {};
  const page = await loadPage(locale, slug).catch(() => null);
  // Sahifa 404 beradi: sarlavha ham shunga mos (robots noindex — Next o'zi qo'yadi)
  const t = getT(locale);
  if (!page) return { title: t('notFound.title') };
  const title = page.seo.title || page.title;
  // Admin SEO tavsifini bo'sh qoldirsa — saytning umumiy tavsifi (`undefined` layout'dagisini ham o'chirardi)
  const description = page.seo.description || t('meta.description');
  return {
    title,
    description,
    alternates: localeAlternates(locale, `/page/${page.slug}`),
    // Next `openGraph` ni butunlay almashtiradi (layout'dagisi bilan birlashtirmaydi) — umumiy maydonlar qayta
    openGraph: {
      title,
      description,
      url: `/${locale}/page/${page.slug}`,
      siteName: t('meta.siteName'),
      locale: locale === 'ru' ? 'ru_RU' : 'uz_UZ',
      type: 'website',
    },
  };
}

/** Statik sahifa: `/{til}/page/<slug>` — footer va menyudagi havolalar shu manzilga olib keladi */
export default async function StaticPage({ params }: { params: Params }) {
  const { locale, slug } = await params;
  if (!isLocale(locale)) notFound();
  const [page, config] = await Promise.all([loadPage(locale, slug), getSiteConfig(locale)]);
  if (!page) notFound();

  return <StaticPageView locale={locale} t={getT(locale)} page={page} pages={config.footerPages} shop={config.shop} />;
}
