import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PromotionsSkeleton } from '@/components/promotions/PromotionsSkeleton';
import { PromotionsView } from '@/components/promotions/PromotionsView';
import { inlineWhenReady } from '@/components/ui/InlineWhenReady';
import { getT, isLocale } from '@/i18n';
import { siteLanguages } from '@/lib/seo/languages';
import { pageMetadata } from '@/lib/seo/metadata';

type Params = Promise<{ locale: string }>;
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = getT(locale);
  // Kanonik havola filtrsiz: `?promotion=1&page=2` alohida sahifa sifatida indekslanmaydi
  return pageMetadata({
    locale,
    path: '/promotions',
    title: t('promotions.title'),
    description: t('promotions.description'),
    languages: await siteLanguages(locale),
  });
}

/**
 * Aksiyalar sahifasi (FE-06): `/uz/promotions`, `/uz/promotions?promotion=<id>` (bosh sahifa, footer, banner,
 * 404 havolalari). Har ochilishda serverdan (`no-store`): admin aksiyani o'chirsa — darhol yo'qoladi (TC3).
 * Birinchi ochilishda mazmun HTML ning o'zida (FE-01 TC2); API sekin yoki xato bo'lsa va sayt ichidan o'tilganda —
 * skeleton bilan oqimda, xato — `error.tsx` (`inlineWhenReady`).
 */
export default async function PromotionsPage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const query = await searchParams;
  return inlineWhenReady({
    content: PromotionsView({ locale, searchParams: query }),
    fallback: <PromotionsSkeleton />,
  });
}
