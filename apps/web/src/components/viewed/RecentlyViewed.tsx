'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ImageIcon } from '@/components/icons';
import { useLocale, useT } from '@/i18n/provider';
import { cn } from '@/lib/cn';
import { formatNumber } from '@/lib/format';
import { productPath } from '@/lib/product';
import { isSaleActive } from '@/lib/sale';
import { recentViewed, useViewed, viewedName, type ViewedProduct } from '@/lib/viewed/store';

/** Mobilda 2 ta (maket), kengroq ekranda 4 ta */
const SHOWN = 4;
const MOBILE_SHOWN = 2;

function ViewedThumb({ item, name }: { item: ViewedProduct; name: string }) {
  const t = useT();
  const [broken, setBroken] = useState(false);
  const label = t('common.productImage', { name });
  return (
    <span className="flex h-[54px] w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-placeholder text-placeholder-ink">
      {item.image && !broken ? (
        // Kichik rasm (44 px): WebP 400w varianti — next/image optimizatori kerak emas
        // eslint-disable-next-line nextjs/no-img-element
        <img
          src={item.image}
          alt={label}
          loading="lazy"
          decoding="async"
          onError={() => setBroken(true)}
          className="size-full object-cover"
        />
      ) : (
        <span role="img" aria-label={label}>
          <ImageIcon size={18} />
        </span>
      )}
    </span>
  );
}

/**
 * «Siz koʻrgan mahsulotlar» (SiteStates «Savat bo'sh»): oxirgi ko'rilgan mahsulotlar — rasm, nom va narx
 * (aksiya muddati o'tmagan bo'lsa — chegirmali, qizil). Yozuvlar brauzerda (`lib/viewed/store`); ro'yxat bo'sh
 * bo'lsa — blok chiqmaydi. Gidratsiyadan keyin chiziladi (savat ham faqat brauzerda).
 */
export function RecentlyViewed({ className }: { className?: string }) {
  const t = useT();
  const locale = useLocale();
  const viewed = useViewed();
  // Har chizishda hozirgi vaqt: aksiya muddati o'tgan bo'lsa oddiy narx ko'rinadi
  const [now] = useState(() => Date.now());
  const items = recentViewed(viewed, now).slice(0, SHOWN);
  if (!items.length) return null;

  return (
    <section aria-labelledby="recently-viewed" className={cn('flex flex-col gap-2.5', className)}>
      <h2 id="recently-viewed" className="text-sm font-bold">
        {t('feedback.viewed')}
      </h2>
      <ul className="grid grid-cols-2 gap-2.5">
        {items.map((item, index) => {
          const sale =
            item.salePrice !== undefined &&
            isSaleActive({ salePrice: item.salePrice, saleEndsAt: item.saleEndsAt ?? null }, now);
          const price = sale ? item.salePrice! : item.price;
          return (
            <li key={item.productId} className={cn('min-w-0', index >= MOBILE_SHOWN && 'max-sm:hidden')}>
              <Link
                href={productPath(locale, item.slug)}
                className="flex min-h-11 items-center gap-2 rounded-lg text-ink no-underline hover:text-brand"
              >
                <ViewedThumb item={item} name={viewedName(item, locale)} />
                <span className="flex min-w-0 flex-col text-xs leading-4">
                  <span className="line-clamp-2 break-words">{viewedName(item, locale)}</span>
                  <b className={cn('font-bold', sale ? 'text-sale' : 'text-ink')}>
                    {formatNumber(price)}
                    <span className="sr-only"> {t('common.currency')}</span>
                  </b>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
