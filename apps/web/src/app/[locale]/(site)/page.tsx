import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { HomeContent } from '@/components/home/HomeContent';
import { HomeSkeleton } from '@/components/home/HomeSkeleton';
import { SearchForm } from '@/components/layout/SearchForm';
import { NavSuspense } from '@/components/ui/NavSuspense';
import { getT, isLocale } from '@/i18n';
import { siteLanguages } from '@/lib/seo/languages';
import { pageMetadata } from '@/lib/seo/metadata';

type Params = Promise<{ locale: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = getT(locale);
  // Sarlavhada sayt nomi bor — shablonsiz
  return pageMetadata({
    locale,
    path: '/',
    title: t('meta.defaultTitle'),
    absoluteTitle: true,
    description: t('meta.description'),
    languages: await siteLanguages(locale),
  });
}

/**
 * Bosh sahifa (FE-03): banner, aksiyalar, kategoriyalar, yangi va xit bloklari admin tartibida, oxirida
 * afzalliklar. Sarlavha, footer va aloqa tugmasi — `(site)/layout.tsx`.
 *
 * Birinchi ochilishda bloklar HTML ning o'zida (JavaScript'siz ham ko'rinadi — FE-01 TC2); sayt ichidan o'tilganda
 * qidiruv qatoridan pastki qism oqim bilan keladi: API sekin bo'lsa o'rnida skeleton turadi (`NavSuspense`).
 * `loading.tsx` ataylab yo'q — u (site) guruhidagi boshqa sahifalarga ham tushardi va birinchi ochilishda ham
 * mazmunni yashirardi.
 */
export default async function HomePage({ params }: { params: Params }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = getT(locale);

  return (
    <>
      {/* Mobil: sarlavha ostidagi qidiruv (desktopda sarlavhaning o'zida) */}
      <div className="px-4 py-2 md:hidden">
        <SearchForm locale={locale} label={t('header.searchPlaceholder')} />
      </div>
      {/*
        Mobilda bo'limlar o'z chetlarini o'zi beradi (suriladigan qatorlar ekran chetigacha boradi).
        pt-3: birinchi bo'lim qidiruv qatoridan 20 px pastda (banner bo'lmasa yoki admin boshqa blokni birinchi qo'ysa);
        banner o'zi 8 px yuqoriga chiqadi — maketdagidek 12 px.
      */}
      <main className="mx-auto flex w-full max-w-[1280px] flex-1 flex-col gap-7 pt-3 md:gap-16 md:px-8 md:pt-6">
        {/* Banner bo'lmasligi mumkin — sahifa sarlavhasi ko'rinmas, bo'lim sarlavhalari h2 */}
        <h1 className="sr-only">{t('meta.defaultTitle')}</h1>
        <NavSuspense fallback={<HomeSkeleton />}>
          <HomeContent locale={locale} />
        </NavSuspense>
      </main>
    </>
  );
}
