'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ImageIcon, MinusIcon, PlusIcon, TrashIcon } from '@/components/icons';
import { Badge } from '@/components/ui/Badge';
import { useLocale, useT } from '@/i18n/provider';
import { discountPercent } from '@/lib/cart/pricing';
import { formatDiscount, formatPrice } from '@/lib/format';
import { productPath } from '@/lib/product';
import { cn } from '@/lib/cn';

export interface CartRow {
  productId: number;
  name: string;
  slug: string | null;
  image: string | null;
  sku: string | null;
  quantity: number;
  /** Hozirgi narx; noma'lum bo'lsa (server javob bermagan, savatda narx yo'q) — null */
  unitPrice: number | null;
  basePrice: number | null;
  /** «+» shu songacha */
  maxQuantity: number;
  /** Sotuvda yo'q yoki tugagan — buyurtmaga kirmaydi */
  unavailable: 'UNAVAILABLE' | 'SOLD_OUT' | null;
}

interface CartItemRowProps {
  row: CartRow;
  onQuantity: (quantity: number) => void;
  onRemove: () => void;
}

/**
 * 36 px (mobil) / 40 px (desktop) tugma: `hit-area` bosish maydonini 44 / 48 px ga kengaytiradi. Chegarada (1 dona,
 * qoldiq tugadi) `disabled` emas, `aria-disabled`: bosilgan tugma o'chib, klaviatura fokusi `<body>` ga tushmasin.
 */
const stepButton =
  'hit-area flex size-9 items-center justify-center text-ink aria-disabled:cursor-not-allowed aria-disabled:text-placeholder-ink md:size-10';

/**
 * Savatdagi bitta mahsulot (Cart / DesktopCart): rasm, nom (mahsulot sahifasiga havola), narx va eski narx,
 * miqdor (−/+), o'chirish; desktopda — artikul, chegirma va qator jami. Sotuvda yo'q yoki tugagan mahsulot
 * xira, belgi bilan va miqdorsiz — buyurtmaga kirmaydi, faqat o'chirish mumkin.
 */
export function CartItemRow({ row, onQuantity, onRemove }: CartItemRowProps) {
  const t = useT();
  const locale = useLocale();
  const [broken, setBroken] = useState(false);
  const href = row.slug ? productPath(locale, row.slug) : null;
  const discounted = row.unitPrice !== null && row.basePrice !== null && row.basePrice > row.unitPrice;
  const percent = discounted ? discountPercent(row.basePrice!, row.unitPrice!) || null : null;
  const removeLabel = t('cart.removeLabel', { name: row.name });
  const atMin = row.quantity <= 1;
  const atMax = row.quantity >= row.maxQuantity;

  const picture =
    row.image && !broken ? (
      // Kichik rasm (≤ 96 px): WebP 400w varianti — next/image optimizatori bu yerda kerak emas
      // eslint-disable-next-line nextjs/no-img-element
      <img
        src={row.image}
        alt={t('common.productImage', { name: row.name })}
        loading="lazy"
        decoding="async"
        onError={() => setBroken(true)}
        className={cn('size-full object-cover', row.unavailable && 'opacity-60')}
      />
    ) : (
      <span
        role="img"
        aria-label={t('common.productImage', { name: row.name })}
        className="flex size-full items-center justify-center text-placeholder-ink"
      >
        <ImageIcon size={24} />
      </span>
    );

  const thumbClass =
    'relative block h-[100px] w-[84px] shrink-0 overflow-hidden rounded-xl bg-placeholder md:h-[120px] md:w-24 md:rounded-card';

  return (
    <li
      data-cart-row={row.productId}
      className="flex gap-3 border-b border-line-soft py-3.5 last:border-0 md:gap-4 md:py-5"
    >
      {href ? (
        <Link href={href} tabIndex={-1} aria-hidden="true" className={thumbClass}>
          {picture}
        </Link>
      ) : (
        <span className={thumbClass}>{picture}</span>
      )}

      <div className="flex min-w-0 flex-1 flex-col gap-1 md:gap-1.5">
        <div className="flex justify-between gap-2">
          {href ? (
            <Link
              href={href}
              className="text-sm leading-5 font-medium break-words text-ink no-underline hover:underline md:text-base md:leading-[22px]"
            >
              {row.name}
            </Link>
          ) : (
            <span className="text-sm leading-5 font-medium break-words md:text-base md:leading-[22px]">{row.name}</span>
          )}
          <button
            type="button"
            aria-label={removeLabel}
            onClick={onRemove}
            className="relative -mt-1.5 -mr-1.5 flex size-8 shrink-0 items-center justify-center rounded-lg text-muted after:absolute after:-inset-1.5 after:content-[''] hover:bg-surface hover:text-ink md:hidden"
          >
            <TrashIcon size={18} />
          </button>
        </div>

        {(row.sku || percent) && (
          <span className="text-caption text-muted max-md:hidden">
            {row.sku && t('cart.sku', { sku: row.sku })}
            {row.sku && percent ? ' · ' : ''}
            {percent ? t('cart.discount', { percent: formatDiscount(percent) }) : ''}
          </span>
        )}

        {row.unitPrice !== null && (
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span
              className={cn(
                'font-display text-[15px] font-extrabold whitespace-nowrap md:text-base',
                discounted && !row.unavailable ? 'text-sale' : 'text-ink',
              )}
            >
              {discounted && <span className="sr-only">{t('price.current')} </span>}
              {formatPrice(row.unitPrice, locale)}
            </span>
            {discounted && (
              <s className="text-xs whitespace-nowrap text-muted md:text-caption">
                <span className="sr-only">{t('price.old')} </span>
                {formatPrice(row.basePrice!, locale)}
              </s>
            )}
          </div>
        )}

        {row.unavailable ? (
          <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 pt-1">
            <Badge variant="out">{row.unavailable === 'SOLD_OUT' ? t('cart.soldOut') : t('cart.unavailable')}</Badge>
            <span className="text-caption text-muted">{t('cart.notInOrder')}</span>
            <RemoveButton label={removeLabel} onClick={onRemove} />
          </div>
        ) : (
          <div className="mt-auto flex flex-wrap items-center gap-3 pt-1">
            <div
              role="group"
              aria-label={t('cart.quantity', { name: row.name })}
              className="flex h-9 items-center rounded-[10px] border border-field md:h-10"
            >
              <button
                type="button"
                aria-label={t('product.decrease')}
                aria-disabled={atMin}
                onClick={() => {
                  if (!atMin) onQuantity(row.quantity - 1);
                }}
                className={stepButton}
              >
                <MinusIcon size={16} />
              </button>
              <span
                aria-live="polite"
                className="min-w-6 text-center text-sm font-semibold tabular-nums md:min-w-7 md:text-[15px]"
              >
                {row.quantity}
              </span>
              <button
                type="button"
                aria-label={t('product.increase')}
                aria-disabled={atMax}
                onClick={() => {
                  if (!atMax) onQuantity(row.quantity + 1);
                }}
                className={stepButton}
              >
                <PlusIcon size={16} />
              </button>
            </div>
            <RemoveButton label={removeLabel} onClick={onRemove} />
          </div>
        )}
      </div>

      {row.unitPrice !== null && !row.unavailable && (
        <div className="flex shrink-0 flex-col items-end gap-0.5 max-md:hidden">
          <span className="text-caption text-muted">{t('cart.lineTotal')}</span>
          <span className="font-display text-lg font-extrabold whitespace-nowrap">
            {formatPrice(row.unitPrice * row.quantity, locale)}
          </span>
        </div>
      )}
    </li>
  );
}

/** Desktop: «O'chirish» yozuvli tugma (mobilda — nom yonidagi ikonka) */
function RemoveButton({ label, onClick }: { label: string; onClick: () => void }) {
  const t = useT();
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="hit-area flex h-10 items-center gap-1.5 rounded-[10px] px-2.5 text-sm font-medium text-muted hover:bg-surface hover:text-ink max-md:hidden"
    >
      <TrashIcon size={18} />
      {t('cart.remove')}
    </button>
  );
}
