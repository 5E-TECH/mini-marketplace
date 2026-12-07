import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { CatalogSkeleton } from '@/components/catalog/CatalogSkeleton';
import { CatalogView } from '@/components/catalog/CatalogView';
import { getT, isLocale } from '@/i18n';
import { localeAlternates } from '@/lib/site-url';

type Params = Promise<{ locale: string }>;
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = getT(locale);
  // Kanonik havola filtrsiz: `?sort=cheap&page=2` alohida sahifa sifatida indekslanmaydi
  return {
    title: t('catalog.title'),
    description: t('catalog.description'),
    alternates: localeAlternates(locale, '/catalog'),
  };
}

/**
 * Butun katalog (FE-04): `/uz/catalog`, `/uz/catalog?isNew=1&sort=new` (bosh sahifadagi «Barchasi»).
 * Kategoriya sahifasi — `catalog/[slug]`. Filtrlar URL'da (`lib/catalog/params.ts`).
 * Mahsulotlar oqimda keladi (`Suspense`), o'rnida skeleton (SiteStates «Yuklanish»).
 */
export default async function CatalogPage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const query = await searchParams;
  return (
    <Suspense fallback={<CatalogSkeleton />}>
      <CatalogView locale={locale} category={null} searchParams={query} />
    </Suspense>
  );
}
