import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { HomeContent } from '@/components/home/HomeContent';
import { HomeSkeleton } from '@/components/home/HomeSkeleton';
import { SearchForm } from '@/components/layout/SearchForm';
import { inlineWhenReady } from '@/components/ui/InlineWhenReady';
import { getT, isLocale } from '@/i18n';
import { getSiteHome } from '@/lib/api/site';
import { parseCatalogParams } from '@/lib/catalog/params';
import { homeConfig, homeSeo } from '@/lib/seo/home';
import { configLanguages } from '@/lib/seo/languages';
import { pageMetadata } from '@/lib/seo/metadata';

type Params = Promise<{ locale: string }>;
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const config = await homeConfig(locale);
  const seo = homeSeo(locale, config);
  // Sarlavhada sayt nomi bor — shablonsiz
  return pageMetadata({
    locale,
    path: '/',
    title: seo.title,
    absoluteTitle: true,
    description: seo.description,
    languages: configLanguages(config),
  });
}

/**
 * Bosh sahifa (FE-03): banner, aksiyalar, kategoriyalar, yangi va xit bloklari admin tartibida, oxirida
 * afzalliklar. Sarlavha, footer va aloqa tugmasi — `(site)/layout.tsx`.
 *
 * Birinchi ochilishda bloklar HTML ning o'zida (JavaScript'siz ham ko'rinadi — FE-01 TC2). `/site/home` sekin
 * bo'lsa va sayt ichidan o'tilganda qidiruv qatoridan pastki qism oqim bilan keladi, o'rnida skeleton
 * (`inlineWhenReady`); har blok o'zi ham shunday (`HomeContent`). `/site/home` xatosi sahifani to'xtatmaydi —
 * `HomeContent` standart tartibni chizadi. `loading.tsx` ataylab yo'q — u (site) guruhidagi boshqa sahifalarga ham
 * tushardi va birinchi ochilishda ham mazmunni yashirardi.
 * `?page=3` — «Barcha mahsulotlar» da yuklangan sahifalar (ro'yxat o'zi yozadi): sahifa yangilansa, havola ulashilsa
 * yoki aksiya muddati tugab server qayta chizsa ham ro'yxat o'sha uzunlikda (scroll joyi yo'qolmaydi).
 */
export default async function HomePage({ params, searchParams }: { params: Params; searchParams?: SearchParams }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = getT(locale);
  const { page } = parseCatalogParams((await searchParams) ?? {});
  // Bloklar ro'yxati kelgach (yoki olinmasa ham) — bloklar o'z muddatini o'zi kutadi
  const blocks = () => <HomeContent locale={locale} page={page} />;
  // h1 — Google sarlavhasi bilan bir xil; sozlamalar layout bilan bitta so'rov, olinmasa — lug'atdagi
  const [content, seo] = await Promise.all([
    inlineWhenReady({
      content: getSiteHome(locale).then(blocks, blocks),
      fallback: <HomeSkeleton />,
    }),
    homeConfig(locale).then((config) => homeSeo(locale, config)),
  ]);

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
        <h1 className="sr-only">{seo.title}</h1>
        {content}
      </main>
    </>
  );
}
