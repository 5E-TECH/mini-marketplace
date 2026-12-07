'use client';

import { useId } from 'react';
import { ChevronDownIcon, MapPinIcon } from '@/components/icons';
import { fieldClass, TextField } from '@/components/ui/TextField';
import { useLocale, useT } from '@/i18n/provider';
import type { DeliveryMethod, DeliveryZone } from '@/lib/api/orders';
import type { DeliveryPrices, ShopInfo } from '@/lib/api/types';
import { ADDRESS_MAX, DELIVERY_ZONES } from '@/lib/cart/checkout';
import { deliveryFee } from '@/lib/cart/pricing';
import { cn } from '@/lib/cn';
import { formatPrice } from '@/lib/format';

interface DeliveryFieldsProps {
  method: DeliveryMethod;
  zone: DeliveryZone;
  address: string;
  /** Mahsulotlar summasi (chegirma bilan) — «N so'mdan bepul» va hudud narxi uchun */
  subtotal: number;
  delivery: DeliveryPrices;
  shop: Pick<ShopInfo, 'address' | 'workingHours'>;
  addressError?: string | null;
  addressId: string;
  onMethod: (method: DeliveryMethod) => void;
  onZone: (zone: DeliveryZone) => void;
  onAddress: (address: string) => void;
}

/**
 * Qabul qilish usuli (TC4): kuryer — hudud va manzil (majburiy); o'zim olib ketaman — manzil o'rniga do'kon manzili
 * (sozlamalar: `delivery.pickupAddress`, bo'lmasa `shop.address`) va ish vaqti.
 *
 * Usul — tabiiy radio tugmalar (klaviatura: strelkalar). Ko'rinishi: mobilda ikki tugma (Cart), desktopda
 * izohli kartalar (DesktopCart). Hudud — API `deliveryZone`: narx sozlamalardan, jami summaga qo'shiladi
 * (maketda hudud yo'q edi — viloyatdagi mijozga Toshkent narxi yozilib qolmasin).
 */
export function DeliveryFields({
  method,
  zone,
  address,
  subtotal,
  delivery,
  shop,
  addressError,
  addressId,
  onMethod,
  onZone,
  onAddress,
}: DeliveryFieldsProps) {
  const t = useT();
  const locale = useLocale();
  const name = useId();
  const zoneId = useId();
  const pickupAddress = delivery.pickupAddress || shop.address;

  const zoneLabel = (value: DeliveryZone) => {
    const fee = deliveryFee('COURIER', value, subtotal, delivery);
    const zoneName = t(`cart.zones.${value}`);
    if (fee === null) return t('cart.zoneAgreed', { zone: zoneName });
    if (fee === 0) return t('cart.zoneFree', { zone: zoneName });
    return t('cart.zoneFee', { zone: zoneName, price: formatPrice(fee, locale) });
  };

  const options: { value: DeliveryMethod; label: string; hint: string }[] = [
    { value: 'COURIER', label: t('cart.courier'), hint: t('cart.courierHint') },
    {
      value: 'PICKUP',
      label: t('cart.pickup'),
      hint: shop.workingHours
        ? t('cart.pickupHint', { hours: lowerFirst(shop.workingHours, locale) })
        : t('cart.pickupHintNoHours'),
    },
  ];

  return (
    <>
      <fieldset className="flex min-w-0 flex-col gap-1.5 md:gap-2">
        <legend className="mb-1.5 text-sm font-semibold md:mb-2">{t('cart.method')}</legend>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-[repeat(auto-fit,minmax(240px,1fr))] md:gap-3">
          {options.map((option) => {
            const checked = method === option.value;
            return (
              <label
                key={option.value}
                className={cn(
                  'flex min-h-12 cursor-pointer items-center justify-center rounded-field border px-2 text-center text-sm font-semibold transition-colors',
                  'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand',
                  'md:grid md:grid-cols-[20px_minmax(0,1fr)] md:content-start md:justify-stretch md:gap-x-3 md:gap-y-1 md:rounded-card md:p-4 md:text-left',
                  checked
                    ? 'border-[1.5px] border-brand bg-brand text-white md:border-2 md:bg-choice-on md:p-[15px] md:text-ink'
                    : 'border-field bg-white text-ink hover:border-brand',
                )}
              >
                <input
                  type="radio"
                  name={name}
                  value={option.value}
                  checked={checked}
                  onChange={() => onMethod(option.value)}
                  className="sr-only"
                />
                <span
                  aria-hidden="true"
                  className={cn(
                    'mt-px size-5 shrink-0 rounded-full max-md:hidden md:row-span-2',
                    checked ? 'border-[6px] border-brand' : 'border-[1.5px] border-radio-off',
                  )}
                />
                <span className="md:text-[15px]">{option.label}</span>
                <span className="text-caption leading-[19px] font-normal text-muted max-md:hidden">{option.hint}</span>
              </label>
            );
          })}
        </div>
      </fieldset>

      {method === 'COURIER' ? (
        <div className="flex flex-col gap-3.5 md:gap-4">
          <div className="flex flex-col gap-1.5">
            <label htmlFor={zoneId} className="text-sm font-semibold">
              {t('cart.zone')}
            </label>
            <span className="relative">
              <select
                id={zoneId}
                value={zone}
                onChange={(event) => onZone(event.target.value as DeliveryZone)}
                className={fieldClass(false, 'h-12 appearance-none pr-10 pl-3.5')}
              >
                {DELIVERY_ZONES.map((value) => (
                  <option key={value} value={value}>
                    {zoneLabel(value)}
                  </option>
                ))}
              </select>
              <ChevronDownIcon
                size={18}
                className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 text-muted"
              />
            </span>
            {delivery.freeFrom !== null && delivery.freeFrom > 0 && (
              <span className="text-caption leading-[19px] text-muted">
                {t('cart.freeFrom', { price: formatPrice(delivery.freeFrom, locale) })}
              </span>
            )}
          </div>
          <TextField
            id={addressId}
            label={t('form.address')}
            name="address"
            autoComplete="street-address"
            placeholder={t('form.addressPlaceholder')}
            maxLength={ADDRESS_MAX}
            value={address}
            error={addressError}
            aria-required="true"
            onChange={(event) => onAddress(event.target.value)}
          />
        </div>
      ) : (
        <div className="flex gap-3 rounded-card bg-surface px-4 py-3.5 text-brand">
          <MapPinIcon size={20} className="mt-0.5 shrink-0" />
          <div className="text-ink">
            <div className="text-[15px] leading-[22px] font-semibold">{pickupAddress || t('cart.pickupNoAddress')}</div>
            <div className="text-sm leading-[21px] text-ink-2">
              {[shop.workingHours, t('cart.pickupNote')].filter(Boolean).join('. ').replace('..', '.')}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

/** «Har kuni 9:00–21:00» → «har kuni 9:00–21:00» (gap o'rtasida) */
function lowerFirst(text: string, locale: string): string {
  return text.charAt(0).toLocaleLowerCase(locale) + text.slice(1);
}
