import Link from 'next/link';
import { PromoTimer } from '@/components/home/PromoTimer';
import { ClockIcon } from '@/components/icons';
import { getT } from '@/i18n';
import type { Locale } from '@/i18n/config';
import type { PromotionCard } from '@/lib/api/types';
import { productCountLabel } from '@/lib/catalog/format';
import type { CatalogFilters } from '@/lib/catalog/params';
import { cn } from '@/lib/cn';
import { promotionPeriod, promotionUntil, showProductsLabel } from '@/lib/promotions/format';
import { promotionsHref } from '@/lib/promotions/view';

/** Mahsulotlar bo'limi — kartadagi tugma shu joyga olib boradi */
export const PRODUCTS_ANCHOR = 'promo-products';

interface PromotionCardsProps {
  promotions: PromotionCard[];
  locale: Locale;
  /** Sahifa yo'li (`/uz/promotions`) va joriy tanlov — kartadagi havola saralashni saqlaydi */
  path: string;
  filters: CatalogFilters;
  /** Server chizgan vaqt — taymer gidratsiyada bir xil */
  now: number;
}

/**
 * Faol aksiya kartalari (MobilePromo / DesktopPromo): «Faol · 1–30-noyabr», nomi, chegirma, tavsif, mahsulotlar
 * soni, taymer (admin o'chirgan bo'lsa — «30-noyabr, 23:59 gacha») va «21 ta mahsulotni koʻrish».
 * Birinchisi — to'q (eng tez tugaydigan, API tartibi), qolganlari — och. Mobilda bir nechta bo'lsa — barmoq
 * bilan suriladigan qator; desktopda — ikki ustunli to'r. Taymer bosh sahifa va mahsulot sahifasidagi bilan bir
 * xil (`PromoTimer`): daqiqa aniqligida, Toshkent vaqtiga bog'liq emas (TC6).
 */
export function PromotionCards({ promotions, locale, path, filters, now }: PromotionCardsProps) {
  const t = getT(locale);
  const single = promotions.length === 1;

  return (
    <section aria-labelledby="promo-active" className="mt-4 md:mt-7">
      <h2 id="promo-active" className="sr-only">
        {t('promotions.activeList')}
      </h2>
      <ul
        className={cn(
          'md:grid md:grid-cols-[repeat(auto-fit,minmax(min(100%,460px),1fr))] md:gap-5 md:p-0',
          single
            ? 'px-4'
            : "relative flex snap-x snap-mandatory scroll-pl-4 gap-3 overflow-x-auto pl-4 scrollbar-none after:w-1 after:shrink-0 after:content-[''] md:overflow-visible md:after:content-none",
        )}
      >
        {promotions.map((promotion, index) => {
          const dark = index === 0;
          // «−20%» — maketdagidek nom yonida (desktopda katta); so'mli va «Maxsus narx» — nom ostida, desktopda kichikroq
          const wideBadge = promotion.badge.length > 5;
          const titleId = `promo-${promotion.id}`;
          return (
            <li
              key={promotion.id}
              className={cn('flex', !single && 'w-[86%] max-w-[380px] shrink-0 snap-start md:w-auto md:max-w-none')}
            >
              <article
                aria-labelledby={titleId}
                className={cn(
                  'flex w-full min-w-0 flex-col gap-3 rounded-[20px] p-[18px] md:min-h-[340px] md:gap-4 md:rounded-[24px] md:px-9 md:py-8',
                  dark ? 'bg-brand text-white [&_:focus-visible]:outline-white' : 'bg-promo-soft text-ink',
                )}
              >
                {/* Chegirma keng bo'lsa («−50 000 soʻm», «Maxsus narx») — nom ostiga tushadi, nom harfma-harf bo'linmaydi */}
                <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
                  <div
                    className={cn('flex min-w-0 flex-[1_1_14ch] flex-col gap-2 md:gap-2.5', wideBadge && 'basis-full')}
                  >
                    <span
                      className={cn(
                        'flex min-h-[26px] items-center gap-1.5 self-start rounded-full px-2.5 py-1 text-xs leading-4 font-semibold',
                        dark ? 'bg-white/15 text-promo-on-dark' : 'bg-white text-ok',
                      )}
                    >
                      <span
                        aria-hidden="true"
                        className={cn('size-1.5 shrink-0 rounded-full', dark ? 'bg-promo-live' : 'bg-ok')}
                      />
                      {t('promotions.live', { period: promotionPeriod(promotion.startsAt, promotion.endsAt, t, now) })}
                    </span>
                    <h3
                      id={titleId}
                      className="font-display text-[22px] leading-7 font-extrabold [overflow-wrap:anywhere] md:text-[34px] md:leading-10 md:tracking-[-0.01em]"
                    >
                      {promotion.name}
                    </h3>
                  </div>
                  {/* Mobil — qizil belgi, desktop — katta raqam */}
                  <span
                    className={cn(
                      'flex h-[26px] shrink-0 items-center rounded-full bg-sale px-2.5 text-[13px] font-bold whitespace-nowrap text-white',
                      'md:h-auto md:rounded-none md:bg-transparent md:px-0 md:font-display md:font-extrabold md:tracking-[-0.03em]',
                      wideBadge ? 'md:text-[40px] md:leading-[48px]' : 'md:text-[64px] md:leading-[64px]',
                      dark ? 'md:text-on-dark-accent' : 'md:text-sale',
                    )}
                  >
                    {promotion.badge}
                  </span>
                </div>

                {promotion.description && (
                  <p
                    className={cn(
                      'text-sm leading-5 md:max-w-[420px] md:text-base md:leading-6',
                      dark ? 'text-promo-on-dark-text' : 'text-ink-2',
                    )}
                  >
                    {promotion.description}
                  </p>
                )}
                <p className={cn('text-sm leading-5', dark ? 'text-promo-on-dark' : 'text-muted')}>
                  {t('promotions.productsNote', { count: productCountLabel(promotion.productCount, locale, t) })}
                </p>

                <div className="mt-auto flex flex-col gap-3 pt-1 md:gap-4">
                  {promotion.showTimer ? (
                    <PromoTimer
                      endsAt={promotion.endsAt}
                      serverNow={now}
                      className={cn(
                        'mt-0 self-start rounded-xl px-3 py-2.5 text-sm leading-5 font-semibold md:mt-0 md:text-[15px]',
                        dark ? 'bg-white/10 text-white' : 'bg-white text-sale',
                      )}
                    />
                  ) : (
                    // Taymer bilan bir xil ko'rinish: oq fonda qizil (och kartada ham kontrast ≥ 4.5)
                    <p
                      className={cn(
                        'flex items-center gap-1.5 self-start rounded-xl px-3 py-2.5 text-sm leading-5 font-semibold md:gap-2 md:text-[15px]',
                        dark ? 'bg-white/10 text-white' : 'bg-white text-sale',
                      )}
                    >
                      <ClockIcon size={16} className="shrink-0" />
                      {promotionUntil(promotion.endsAt, t, now)}
                    </p>
                  )}
                  <Link
                    href={`${promotionsHref(path, { sort: filters.sort, promotion: promotion.id })}#${PRODUCTS_ANCHOR}`}
                    className={cn(
                      'flex min-h-12 items-center justify-center self-stretch rounded-full px-[22px] py-2 text-center text-[15px] leading-5 font-semibold no-underline md:self-start',
                      dark
                        ? 'bg-white text-brand hover:bg-surface hover:text-brand'
                        : 'border-[1.5px] border-ink text-ink hover:bg-white hover:text-ink',
                    )}
                  >
                    {showProductsLabel(promotion.productCount, locale, t)}
                  </Link>
                </div>
              </article>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
