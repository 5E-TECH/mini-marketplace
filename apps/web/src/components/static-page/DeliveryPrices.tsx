import { TruckIcon } from '@/components/icons';
import type { Locale } from '@/i18n/config';
import type { Translate } from '@/i18n/translator';
import type { DeliveryPrices as DeliveryPricesData } from '@/lib/api/types';
import { cn } from '@/lib/cn';
import { formatPrice } from '@/lib/format';
import { deliveryRows } from '@/lib/static-page';

interface Props {
  locale: Locale;
  t: Translate;
  delivery: DeliveryPricesData;
}

/**
 * «Yetkazib berish va to'lov» sahifasidagi narxlar jadvali — admin sozlamalaridan (`/site/pages/…` → `delivery`),
 * matnga qo'lda yozilmaydi: narx o'zgarsa jadval ham o'zgaradi. Tor ekranda jadval o'z ichida suriladi, sahifa emas.
 */
export function DeliveryPrices({ locale, t, delivery }: Props) {
  const rows = deliveryRows(delivery);
  if (!rows.length) return null;
  const price = (value: number | null) =>
    value === null ? t('staticPage.byAgreement') : value === 0 ? t('staticPage.free') : formatPrice(value, locale);

  return (
    // Bo'lim landmark emas: nomli hudud bitta — suriladigan jadval (bir xil nomli ikki hudud bo'lmasin)
    <section className="flex flex-col gap-3">
      <h2
        id="delivery-prices"
        className="flex items-center gap-2.5 font-display text-h2 font-extrabold md:text-2xl md:leading-[30px]"
      >
        <span className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-surface text-brand">
          <TruckIcon size={20} />
        </span>
        {t('staticPage.deliveryTitle')}
      </h2>
      <div
        // Suriladigan hudud klaviatura bilan ham suriladi (axe: scrollable-region-focusable)
        // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex
        tabIndex={0}
        role="region"
        aria-labelledby="delivery-prices"
        className="relative overflow-x-auto overscroll-x-contain rounded-field border border-line md:max-w-[760px]"
      >
        <table className="w-full min-w-[300px] border-collapse text-sm leading-5 md:text-[15px] md:leading-[22px]">
          <thead>
            <tr className="bg-surface">
              <th scope="col" className="px-3 py-2.5 text-left font-semibold">
                {t('staticPage.region')}
              </th>
              <th scope="col" className="px-3 py-2.5 text-right font-semibold">
                {t('staticPage.price')}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key} className="border-t border-line">
                <th scope="row" className="px-3 py-2.5 text-left align-top font-normal">
                  {t(`staticPage.${row.key}`)}
                  {row.note && <span className="mt-0.5 block text-caption text-muted">{row.note}</span>}
                </th>
                {/* Narx bo'linmaydi; «Menejer bilan kelishiladi» tor ekranda ikki qatorga tushadi */}
                <td className={cn('px-3 py-2.5 text-right align-top', row.price !== null && 'whitespace-nowrap')}>
                  {price(row.price)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {delivery.freeFrom !== null && delivery.freeFrom > 0 && (
        <p className="text-sm leading-[21px] text-ink-2 md:text-[15px] md:leading-6">
          {t('staticPage.freeFrom', { sum: formatPrice(delivery.freeFrom, locale) })}
        </p>
      )}
    </section>
  );
}
