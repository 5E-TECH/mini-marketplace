import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { CatalogSkeleton } from '@/components/catalog/CatalogSkeleton';
import { CatalogView } from '@/components/catalog/CatalogView';
import { NavSuspense } from '@/components/ui/NavSuspense';
import { getT, isLocale } from '@/i18n';
import { siteLanguages } from '@/lib/seo/languages';
import { pageMetadata } from '@/lib/seo/metadata';

type Params = Promise<{ locale: string }>;
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = getT(locale);
  // Kanonik havola filtrsiz: `?sort=cheap&page=2` alohida sahifa sifatida indekslanmaydi
  return pageMetadata({
    locale,
    path: '/catalog',
    title: t('catalog.title'),
    description: t('catalog.description'),
    languages: await siteLanguages(locale),
  });
}

/**
 * Butun katalog (FE-04): `/uz/catalog`, `/uz/catalog?isNew=1&sort=new` (bosh sahifadagi «Barchasi»).
 * Kategoriya sahifasi — `catalog/[slug]`. Filtrlar URL'da (`lib/catalog/params.ts`).
 * Birinchi ochilishda mahsulotlar HTML ning o'zida (JavaScript'siz ham — FE-01 TC2); sayt ichidan o'tilganda oqimda
 * keladi, o'rnida skeleton (SiteStates «Yuklanish», `NavSuspense`).
 */
export default async function CatalogPage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const query = await searchParams;
  return (
    <NavSuspense fallback={<CatalogSkeleton />}>
      <CatalogView locale={locale} category={null} searchParams={query} />
    </NavSuspense>
  );
}
