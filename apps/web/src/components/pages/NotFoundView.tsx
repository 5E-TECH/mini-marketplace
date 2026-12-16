import type { ReactNode } from 'react';
import { SimpleHeader } from '@/components/layout/SimpleHeader';
import { SiteShell } from '@/components/layout/SiteShell';
import { SearchBox } from '@/components/search/SearchBox';
import { ButtonLink } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { InlineWhenReady } from '@/components/ui/InlineWhenReady';
import { localePath, type Locale } from '@/i18n/config';
import type { Translate } from '@/i18n/translator';
import { getCachedSiteConfig } from '@/lib/api/site';
import { NotFoundPromotions } from './NotFoundPromotions';

/**
 * Qidiruv: sarlavhadagi bilan bir xil — yozish paytida takliflar (FE-05), JavaScript'siz oddiy forma (`/search?q=…`).
 * Bu yerda alohida «Qidirish» tugmasi bilan.
 */
function NotFoundSearch({ t }: { t: Translate }) {
  return (
    <SearchBox
      label={t('header.searchPlaceholder')}
      formLabel={t('notFound.searchLabel')}
      submitLabel={t('notFound.searchSubmit')}
      className="mt-2.5 w-full max-w-[560px]"
      fieldClassName="h-[52px] rounded-btn px-4"
      submitClassName="h-[52px] shrink-0 rounded-btn bg-ink px-5 text-[15px] font-semibold text-white hover:bg-brand md:px-[22px]"
    />
  );
}

/**
 * 404 mazmuni (Mobile404, Desktop404): sabab, qidiruv, katalog va bosh sahifa tugmalari, «Hozir aksiyada»
 * mahsulotlari. Birinchi ochilishda aksiyalar HTML ning o'zida (JavaScript'siz ham — FE-01 TC2; ro'yxat 60 s
 * keshda); API sekin bo'lsa va sayt ichidan o'tilganda alohida oqimda keladi (`InlineWhenReady`) — 404 xabari ularni
 * kutmaydi. API ishlamasa blok chiqmaydi, sahifa baribir ochiladi.
 */
export function NotFoundContent({ locale, t }: { locale: Locale; t: Translate }) {
  return (
    <main className="flex-1 pt-10 pb-12 md:pt-14 md:pb-16">
      <EmptyState
        as="h1"
        variant="page"
        className="px-4 sm:px-6"
        icon={
          <span className="font-display text-[56px] font-extrabold tracking-[-0.04em] text-brand md:text-[80px]">
            404
          </span>
        }
        title={t('notFound.title')}
        text={
          <>
            {t('notFound.text')}
            <span className="hidden md:inline"> {t('notFound.hint')}</span>
          </>
        }
        actions={
          <>
            <ButtonLink href={localePath(locale, '/catalog')} block className="sm:w-auto">
              {t('notFound.toCatalog')}
            </ButtonLink>
            <ButtonLink href={localePath(locale)} variant="outline" block className="sm:w-auto">
              {t('notFound.toHome')}
            </ButtonLink>
          </>
        }
      >
        <NotFoundSearch t={t} />
      </EmptyState>
      <InlineWhenReady content={NotFoundPromotions({ locale })} fallback={null} />
    </main>
  );
}

/**
 * Sayt qobig'isiz 404 (logotip va til): 404 sahifasi sozlamalarni ololmaganda (API ishlamayapti) — `notFoundPage`.
 * I18nProvider ichida chiziladi (til tanlagich uchun).
 */
export function NotFoundView({ locale, t }: { locale: Locale; t: Translate }) {
  return (
    <>
      <SimpleHeader locale={locale} />
      <NotFoundContent locale={locale} t={t} />
    </>
  );
}

/**
 * Sayt guruhidan tashqaridagi 404 sahifasi — mos yo'li yo'q manzil (`global-not-found.tsx`) va yo'q reklama buyurtma
 * sahifasi (`[locale]/not-found.tsx`): sayt qobig'i bilan (Desktop404 — kategoriyalar, qidiruv, savat, footer), xuddi
 * `(site)` ichidagi `notFound()` dagidek. Eskirgan reklama havolasidan kelgan mijoz boshi berk yo'lga kirmaydi (FE-11,
 * FE-02): buyurtma sahifasidagi «menyu, qidiruv va savat yo'q» qoidasi (FE-08) — sotiladigan mahsulot bor sahifa uchun.
 * Bitta ko'rinish: proxy hujjat so'rovini global 404 ga yuboradimi yoki sayt ichida `notFound()` chiziladimi — farqi yo'q.
 *
 * Qobiq ma'lumoti 60 s keshdan (`cached`): bot tekshiruvlari (/wp-login.php, /.env) API ga `no-store` so'rov
 * yubormaydi. Sozlamalarni olib bo'lmasa (API ishlamayapti) ham 404 chiqadi — logotip va til bilan (`NotFoundView`).
 * Komponent emas, funksiya: chaqiruvchi tayyor elementni oladi (qobiq yoki qobiqsiz).
 */
export async function notFoundPage(locale: Locale, t: Translate): Promise<ReactNode> {
  // So'rov qobiq va Pixel bilan umumiy (React `cache`) — ikkinchi marta API ga bormaydi
  const withShell = await getCachedSiteConfig(locale).then(
    () => true,
    (error: unknown) => {
      console.error('[404] Sozlamalar olinmadi — oddiy sarlavha bilan:', error);
      return false;
    },
  );
  return withShell ? (
    <SiteShell locale={locale} cached>
      <NotFoundContent locale={locale} t={t} />
    </SiteShell>
  ) : (
    <NotFoundView locale={locale} t={t} />
  );
}
