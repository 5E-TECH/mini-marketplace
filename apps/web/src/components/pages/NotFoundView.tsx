import { Suspense } from 'react';
import { SimpleHeader } from '@/components/layout/SimpleHeader';
import { SearchBox } from '@/components/search/SearchBox';
import { ButtonLink } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { localePath, type Locale } from '@/i18n/config';
import type { Translate } from '@/i18n/translator';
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
 * mahsulotlari. Aksiyalar alohida oqimda keladi (`Suspense`) — 404 xabari ularni kutmaydi; API ishlamasa
 * blok chiqmaydi, sahifa baribir ochiladi.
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
      <Suspense fallback={null}>
        <NotFoundPromotions locale={locale} />
      </Suspense>
    </main>
  );
}

/**
 * Sayt qobig'isiz 404: `global-not-found.tsx` (hech bir yo'lga mos kelmagan manzil) va `[locale]/not-found.tsx`
 * (sayt guruhidan tashqaridagi sahifa). `(site)` ichidagi `notFound()` — `(site)/not-found.tsx`: to'liq sarlavha
 * va footer bilan. I18nProvider ichida chiziladi (til tanlagich uchun).
 */
export function NotFoundView({ locale, t }: { locale: Locale; t: Translate }) {
  return (
    <>
      <SimpleHeader locale={locale} />
      <NotFoundContent locale={locale} t={t} />
    </>
  );
}
