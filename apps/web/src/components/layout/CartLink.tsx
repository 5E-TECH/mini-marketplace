'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import { BagIcon } from '@/components/icons';
import { localePath } from '@/i18n/config';
import { useLocale, useT } from '@/i18n/provider';
import { captureAttribution } from '@/lib/cart/attribution';
import { formatCartCount, useCartCount } from '@/lib/cart/store';
import { cn } from '@/lib/cn';
import type { MessageKey } from '@/i18n/translator';

const CART_LABEL = {
  one: 'header.cartCount.one',
  few: 'header.cartCount.few',
  many: 'header.cartCount.many',
  other: 'header.cartCount.other',
} as const satisfies Record<string, MessageKey>;

/** «Savat, 2 ta mahsulot» / «Корзина, 2 товара» — ruschada son shakli uch xil */
function cartLabelKey(locale: string, count: number): MessageKey {
  const form = new Intl.PluralRules(locale).select(count);
  return form in CART_LABEL ? CART_LABEL[form as keyof typeof CART_LABEL] : CART_LABEL.other;
}

/**
 * Savat havolasi soni bilan. Soni brauzerdagi savatdan olinadi va hamma oynada bir xil yangilanadi;
 * server render paytida belgisiz chiqadi (savat faqat brauzerda).
 *
 * `icon` — mobil sarlavha (44 px ikonka), `button` — desktop («Savat» yozuvli to'q tugma).
 */
export function CartLink({ variant }: { variant: 'icon' | 'button' }) {
  const t = useT();
  const locale = useLocale();
  const count = useCartCount();
  const label = count ? t(cartLabelKey(locale, count), { count }) : t('common.cart');
  const badge = count ? formatCartCount(count) : null;
  const href = localePath(locale, '/cart');

  // Reklama manbasi (utm, fbclid) buyurtmaga (FE-10): savat havolasi har bir sahifada — sahifa ochilganda bir marta
  useEffect(() => captureAttribution(), []);

  if (variant === 'icon') {
    return (
      <Link
        href={href}
        aria-label={label}
        className="relative flex size-11 shrink-0 items-center justify-center rounded-btn-sm text-ink hover:bg-surface hover:text-ink"
      >
        <BagIcon size={22} strokeWidth={1.8} />
        {badge && (
          <span
            aria-hidden="true"
            className="absolute top-1.5 right-[5px] flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-sale px-1 text-[11px] leading-none font-bold text-white tabular-nums"
          >
            {badge}
          </span>
        )}
      </Link>
    );
  }

  return (
    <Link
      href={href}
      aria-label={label}
      className={cn(
        'flex h-11 shrink-0 items-center gap-2 rounded-btn-sm bg-brand px-3.5 text-sm font-semibold text-white no-underline',
        'transition-colors duration-150 hover:bg-ink hover:text-white',
      )}
    >
      <BagIcon size={20} strokeWidth={1.8} />
      {t('common.cart')}
      {badge && (
        <span
          aria-hidden="true"
          className="flex h-5 min-w-5 items-center justify-center rounded-full bg-sale px-1 text-xs leading-none font-bold tabular-nums"
        >
          {badge}
        </span>
      )}
    </Link>
  );
}
