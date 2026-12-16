import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { StaticPageView } from '@/components/static-page/StaticPageView';
import { getT, isLocale, type Locale } from '@/i18n';
import { isMissingError } from '@/lib/api/client';
import { getSiteConfig, getSitePage, isPageSlug } from '@/lib/api/site';
import type { SitePage } from '@/lib/api/types';
import { errorMetadata, notFoundMetadata, pageMetadata } from '@/lib/seo/metadata';
import { staticPageLanguages } from '@/lib/seo/static-page';

type Params = Promise<{ locale: string; slug: string }>;

/**
 * Nashr etilgan sahifa; qoralama, o'chirilgan yoki noto'g'ri manzil (API 404 yoki 400) — null (sahifa 404 beradi).
 * API o'chgan bo'lsa xato yuqoriga ketadi — `(site)/error.tsx` «Sahifani ochib bo'lmadi» ko'rsatadi.
 */
async function loadPage(locale: Locale, slug: string): Promise<SitePage | null> {
  if (!isPageSlug(slug)) return null;
  try {
    return await getSitePage(locale, slug);
  } catch (error) {
    if (isMissingError(error)) return null;
    throw error;
  }
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale, slug } = await params;
  if (!isLocale(locale)) return {};
  // Til tekshiruvi (ruscha nusxa bormi) sahifa so'rovi bilan bir vaqtda — javobni ketma-ket kutmaydi
  const [page, languages] = await Promise.all([
    loadPage(locale, slug).catch(() => undefined),
    staticPageLanguages(slug, locale),
  ]);
  // API xatosi — sahifa xato sahifasini ko'rsatadi: sarlavha ham shuniki («topilmadi» emas)
  if (page === undefined) return errorMetadata(locale);
  // Sahifa 404 beradi: sarlavha ham shunga mos, kanonik/hreflang yo'q (robots noindex — Next o'zi qo'yadi)
  if (!page) return notFoundMetadata(locale);
  const t = getT(locale);
  const title = page.seo.title || page.title;
  // Admin SEO tavsifini bo'sh qoldirsa — saytning umumiy tavsifi (`undefined` layout'dagisini ham o'chirardi)
  const description = page.seo.description || t('meta.description');
  // Ruscha matni yo'q sahifa (`fallback`) — faqat uz: `/ru/…` kanonik bilan `/uz/…` ga, hreflang `ru` yo'q
  return pageMetadata({
    locale,
    path: `/page/${page.slug}`,
    title,
    description,
    languages,
    og: { title },
  });
}

/** Statik sahifa: `/{til}/page/<slug>` — footer va menyudagi havolalar shu manzilga olib keladi */
export default async function StaticPage({ params }: { params: Params }) {
  const { locale, slug } = await params;
  if (!isLocale(locale)) notFound();
  const [page, config] = await Promise.all([loadPage(locale, slug), getSiteConfig(locale)]);
  if (!page) notFound();

  return <StaticPageView locale={locale} t={getT(locale)} page={page} pages={config.footerPages} shop={config.shop} />;
}
