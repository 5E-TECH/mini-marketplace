import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Breadcrumbs } from '@/components/catalog/CatalogHeader';
import { SearchPageBar } from '@/components/search/SearchPageBar';
import { SearchResultsView, SearchStart } from '@/components/search/SearchResultsView';
import { SearchSkeleton } from '@/components/search/SearchSkeleton';
import { inlineWhenReady } from '@/components/ui/InlineWhenReady';
import { getT, isLocale } from '@/i18n';
import { localePath } from '@/i18n/config';
import { parseSearchParams } from '@/lib/search/params';
import { siteLanguages } from '@/lib/seo/languages';
import { pageMetadata } from '@/lib/seo/metadata';

type Params = Promise<{ locale: string }>;
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: SearchParams;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = getT(locale);
  const { state } = parseSearchParams(await searchParams);
  // Qidiruv natijalari qidiruv tizimlarida alohida sahifa bo'lib chiqmasin; havolalar bo'yicha yurilaveradi.
  // Kanonik — so'rovsiz `/search` (layout'dan bosh sahifaniki meros qolmaydi)
  return pageMetadata({
    locale,
    path: '/search',
    title: state.q ? t('search.metaTitle', { query: state.q }) : t('search.title'),
    description: t('search.description'),
    languages: await siteLanguages(locale),
    robots: 'noindex',
  });
}

/**
 * Qidiruv (FE-05): `/uz/search?q=futbolka` — natijalar, tablar, saralash; `?q` siz — «Nima qidiryapsiz?».
 * Mobilda sahifa tepasida «Orqaga» va qidiruv maydoni (MobileSearch), desktopda — sarlavhadagi maydon.
 * Birinchi ochilishda natijalar HTML ning o'zida (JavaScript'siz forma yuborilganda ham — FE-01 TC2); API sekin yoki
 * xato bo'lsa — skeleton bilan oqimda, xato — `error.tsx` (`inlineWhenReady`). Sayt ichida yangi so'rovda skeleton
 * (`key`), saralash/tab almashganda eski ro'yxat xiralashadi.
 */
export default async function SearchPage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = getT(locale);
  const { state, page } = parseSearchParams(await searchParams);
  const results = state.q ? (
    await inlineWhenReady({
      key: state.q,
      content: SearchResultsView({ locale, state, page }),
      fallback: <SearchSkeleton />,
    })
  ) : (
    <SearchStart locale={locale} />
  );

  return (
    <>
      <SearchPageBar query={state.q} label={t('header.searchPlaceholder')} />
      <main className="mx-auto flex w-full max-w-[1280px] flex-1 flex-col pt-2 pb-12 md:gap-0 md:px-8 md:pt-5 md:pb-16">
        <div className="hidden md:block">
          <Breadcrumbs
            items={[{ name: t('common.home'), href: localePath(locale) }, { name: t('search.title') }]}
            label={t('catalog.breadcrumbs')}
          />
        </div>
        {results}
      </main>
    </>
  );
}
