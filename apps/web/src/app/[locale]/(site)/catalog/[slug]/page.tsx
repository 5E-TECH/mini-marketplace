import type { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import { Suspense } from 'react';
import { CatalogSkeleton } from '@/components/catalog/CatalogSkeleton';
import { CatalogView } from '@/components/catalog/CatalogView';
import { getT, isLocale } from '@/i18n';
import { localePath, type Locale } from '@/i18n/config';
import { getCategory } from '@/lib/api/categories';
import { ApiError } from '@/lib/api/client';
import type { CategoryPage } from '@/lib/api/types';
import { localeAlternates } from '@/lib/site-url';

type Params = Promise<{ locale: string; slug: string }>;
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** Kategoriya; yo'q yoki yashirilgan — null (404). API o'chgan bo'lsa — xato sahifasi */
async function findCategory(locale: Locale, slug: string): Promise<CategoryPage | null> {
  try {
    return await getCategory(locale, slug);
  } catch (error) {
    if (error instanceof ApiError && error.isNotFound) return null;
    throw error;
  }
}

/** So'rov satri o'zgarmaydi (utm va filtrlar yangi manzilga ham o'tadi) */
function queryString(searchParams: Record<string, string | string[] | undefined>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(searchParams)) {
    for (const item of Array.isArray(value) ? value : value === undefined ? [] : [value]) params.append(key, item);
  }
  const search = params.toString();
  return search ? `?${search}` : '';
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale, slug } = await params;
  if (!isLocale(locale)) return {};
  const category = await findCategory(locale, slug);
  if (!category) return {};
  const t = getT(locale);
  return {
    title: category.name,
    description: t('catalog.categoryDescription', { name: category.name }),
    alternates: localeAlternates(locale, `/catalog/${category.slug}`),
  };
}

/**
 * Kategoriya sahifasi (FE-04): `/uz/catalog/kiyim` — ota kategoriya bolalari bilan, `/uz/catalog/futbolkalar`
 * — bitta tur. Eski havola (admin slugni o'zgartirgan) — yangisiga doimiy yo'naltiriladi, filtrlar saqlanadi.
 *
 * Kategoriya `Suspense` dan oldin tekshiriladi: javob oqimi boshlanmasdan — yo'q kategoriya haqiqiy 404,
 * eski havola haqiqiy 308 (oqim ichida ikkalasi ham 200 bo'lib ketardi). Mahsulotlar oqimda, o'rnida skeleton.
 * `loading.tsx` shu sababli yo'q.
 */
export default async function CategoryCatalogPage({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: SearchParams;
}) {
  const { locale, slug } = await params;
  if (!isLocale(locale)) notFound();
  const [category, query] = await Promise.all([findCategory(locale, slug), searchParams]);
  if (!category) notFound();
  if (category.slug !== slug)
    permanentRedirect(`${localePath(locale, `/catalog/${category.slug}`)}${queryString(query)}`);
  return (
    <Suspense fallback={<CatalogSkeleton />}>
      <CatalogView locale={locale} category={category} searchParams={query} />
    </Suspense>
  );
}
