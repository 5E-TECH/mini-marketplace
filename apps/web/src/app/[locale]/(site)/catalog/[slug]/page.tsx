import type { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import { CatalogSkeleton } from '@/components/catalog/CatalogSkeleton';
import { CatalogView } from '@/components/catalog/CatalogView';
import { inlineWhenReady } from '@/components/ui/InlineWhenReady';
import { getT, isLocale } from '@/i18n';
import { localePath, type Locale } from '@/i18n/config';
import { getCategory } from '@/lib/api/categories';
import { isMissingError } from '@/lib/api/client';
import type { CategoryPage } from '@/lib/api/types';
import { siteLanguages } from '@/lib/seo/languages';
import { errorMetadata, notFoundMetadata, pageMetadata } from '@/lib/seo/metadata';

type Params = Promise<{ locale: string; slug: string }>;
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/**
 * Kategoriya; yo'q, yashirilgan yoki API qabul qilmaydigan slug (400 — 200 belgidan uzun) — null (404). API o'chgan
 * bo'lsa — xato sahifasi.
 */
async function findCategory(locale: Locale, slug: string): Promise<CategoryPage | null> {
  try {
    return await getCategory(locale, slug);
  } catch (error) {
    if (isMissingError(error)) return null;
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
  // API xatosi — sahifaning o'zi xato sahifasini ko'rsatadi: metadata yiqilmaydi (head butunlay tushib qolmasin)
  const category = await findCategory(locale, slug).catch(() => undefined);
  if (category === undefined) return errorMetadata(locale);
  // Yo'q kategoriya — sahifa 404: sarlavha shunga mos, kanonik/hreflang yo'q
  if (!category) return notFoundMetadata(locale);
  const t = getT(locale);
  // Kanonik — filtrsiz asosiy kategoriya (`?sort=cheap&inStock=1` alohida sahifa sifatida indekslanmaydi).
  // Sarlavha va tavsif — admin SEO matni; kiritilmagan (yoki eski API, `seo` yo'q) — nom va umumiy tavsif
  return pageMetadata({
    locale,
    path: `/catalog/${category.slug}`,
    title: category.seo?.title ?? category.name,
    description: category.seo?.description ?? t('catalog.categoryDescription', { name: category.name }),
    languages: await siteLanguages(locale),
  });
}

/**
 * Kategoriya sahifasi (FE-04): `/uz/catalog/kiyim` — ota kategoriya bolalari bilan, `/uz/catalog/futbolkalar`
 * — bitta tur. Eski havola (admin slugni o'zgartirgan) — yangisiga doimiy yo'naltiriladi, filtrlar saqlanadi.
 *
 * Kategoriya mahsulotlardan oldin tekshiriladi: javob oqimi boshlanmasdan — yo'q kategoriya haqiqiy 404,
 * eski havola haqiqiy 308 (oqim ichida ikkalasi ham 200 bo'lib ketardi). Birinchi ochilishda mahsulotlar HTML ning
 * o'zida (FE-01 TC2); API sekin yoki xato bo'lsa va sayt ichidan o'tilganda — oqimda, o'rnida skeleton
 * (`inlineWhenReady`). `loading.tsx` shu sababli yo'q.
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
  return inlineWhenReady({
    content: CatalogView({ locale, category, searchParams: query }),
    fallback: <CatalogSkeleton />,
  });
}
