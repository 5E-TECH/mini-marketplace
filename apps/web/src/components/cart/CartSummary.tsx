'use client';

import { useLocale, useT } from '@/i18n/provider';
import type { CartTotals } from '@/lib/cart/pricing';
import { cn } from '@/lib/cn';
import { formatPrice } from '@/lib/format';

interface CartSummaryProps {
  totals: CartTotals;
  /** `mobile` — mahsulotlar ostidagi kulrang karta (Cart), `desktop` — o'ng ustundagi «Buyurtmangiz» (DesktopCart) */
  variant: 'mobile' | 'desktop';
  className?: string;
}

/**
 * Summa: mahsulotlar (chegirmasiz), chegirma, yetkazish va jami. Yetkazish narxi noma'lum (hudud narxi
 * sozlamalarda yo'q) — «Menejer bilan kelishiladi», jami unga qo'shilmaydi (API ham shunday hisoblaydi).
 */
export function CartSummary({ totals, variant, className }: CartSummaryProps) {
  const t = useT();
  const locale = useLocale();
  const delivery =
    totals.deliveryFee === null
      ? t('cart.deliveryAgreed')
      : totals.deliveryFee === 0
        ? t('cart.free')
        : formatPrice(totals.deliveryFee, locale);
  const desktop = variant === 'desktop';

  const row = 'flex justify-between gap-3';

  return (
    <div
      className={cn(
        'flex flex-col gap-2.5 text-sm leading-5',
        desktop && 'gap-3 text-[15px] leading-[22px]',
        className,
      )}
    >
      <dl className="contents">
        <div className={row}>
          <dt className="text-muted">{t('cart.summaryItems', { count: totals.count })}</dt>
          <dd className="whitespace-nowrap">{formatPrice(totals.itemsTotal, locale)}</dd>
        </div>
        {totals.discount > 0 && (
          <div className={row}>
            <dt className="text-muted">{t('cart.summaryDiscount')}</dt>
            <dd className="font-semibold whitespace-nowrap text-sale">−{formatPrice(totals.discount, locale)}</dd>
          </div>
        )}
        <div className={row}>
          <dt className="text-muted">{t('cart.summaryDelivery')}</dt>
          <dd className="text-right">{delivery}</dd>
        </div>
      </dl>
      <div aria-hidden="true" className="h-px bg-line" />
      <dl className="contents">
        <div className={cn(row, 'items-baseline')}>
          <dt className={cn('font-semibold', desktop ? 'text-base' : 'text-[15px]')}>{t('cart.summaryTotal')}</dt>
          <dd
            className={cn(
              'font-display font-extrabold whitespace-nowrap',
              desktop ? 'text-[26px] leading-8' : 'text-[22px] leading-7',
            )}
          >
            {formatPrice(totals.total, locale)}
          </dd>
        </div>
      </dl>
    </div>
  );
}
