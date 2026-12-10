'use client';

import { BagIcon } from '@/components/icons';
import { ButtonLink } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { RecentlyViewed } from '@/components/viewed/RecentlyViewed';
import { localePath } from '@/i18n/config';
import { useLocale, useT } from '@/i18n/provider';

/**
 * Bo'sh savat (SiteStates «Savat bo'sh»): aksiyalarga va katalogga havola, pastida «Siz koʻrgan mahsulotlar»
 * (mahsulot ko'rilmagan bo'lsa — yo'q).
 */
export function EmptyCart() {
  const t = useT();
  const locale = useLocale();
  return (
    <>
      <EmptyState
        icon={<BagIcon size={40} strokeWidth={1.5} />}
        title={t('empty.cartTitle')}
        text={t('empty.cartText')}
        className="pt-14 pb-10 md:pt-16"
        actions={
          <>
            <ButtonLink href={localePath(locale, '/promotions')} block className="sm:w-auto">
              {t('empty.seePromotions')}
            </ButtonLink>
            <ButtonLink href={localePath(locale, '/catalog')} variant="outline" block className="sm:w-auto">
              {t('empty.toCatalog')}
            </ButtonLink>
          </>
        }
      />
      <RecentlyViewed className="border-t-8 border-surface px-4 pt-4 pb-2 md:mx-auto md:w-full md:max-w-xl md:rounded-panel md:border-0 md:bg-surface md:p-5" />
    </>
  );
}

/**
 * Savat brauzer xotirasida — server uni ko'rmaydi. Gidratsiyagacha (va JS siz) mahsulot qatorlari o'rnida
 * kulrang bloklar: bo'sh savat bir lahza ham ko'rinib ketmaydi.
 */
export function CartSkeleton() {
  const t = useT();
  return (
    <div role="status" aria-label={t('cart.loading')} className="flex flex-col gap-6 px-4 pt-2 md:px-0">
      <div aria-hidden="true" className="flex flex-col">
        {[0, 1].map((index) => (
          <div key={index} className="flex gap-3 border-b border-line-soft py-3.5 md:gap-4 md:py-5">
            <div className="h-[100px] w-[84px] shrink-0 animate-shimmer rounded-xl bg-surface md:h-[120px] md:w-24" />
            <div className="flex flex-1 flex-col gap-2">
              <div className="h-3.5 w-4/5 animate-shimmer rounded-md bg-line-soft" />
              <div className="h-4 w-2/5 animate-shimmer rounded-md bg-line-soft" />
              <div className="mt-auto h-9 w-28 animate-shimmer rounded-[10px] bg-surface" />
            </div>
          </div>
        ))}
      </div>
      <div aria-hidden="true" className="h-40 animate-shimmer rounded-2xl bg-surface md:max-w-sm" />
    </div>
  );
}
