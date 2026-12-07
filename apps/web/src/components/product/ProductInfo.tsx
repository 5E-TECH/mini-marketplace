import type { ReactNode } from 'react';
import { PromoTimer } from '@/components/home/PromoTimer';
import { AvailabilityStatus } from '@/components/ui/AvailabilityStatus';
import { getT } from '@/i18n';
import type { Locale } from '@/i18n/config';
import type { ProductDetail } from '@/lib/api/types';
import { cn } from '@/lib/cn';
import { formatPrice } from '@/lib/format';
import { stockCount } from '@/lib/product';

interface ProductInfoProps {
  product: ProductDetail;
  locale: Locale;
  /** Chegirma hozir amaldami (`isSaleActive`, server vaqti bilan) */
  onSale: boolean;
  /** Server render qilgan payt — taymer gidratsiyada server bilan bir xil matn beradi */
  now: number;
  /** Xarid tugmalari (`ProductActions`) */
  children: ReactNode;
}

/**
 * Nom, artikul va brend, narx (chegirmada — qizil, eski narx chizilgan), aksiya taymeri, mavjudlik va qisqa tavsif.
 * Hammasi serverda chiziladi: sahifa manbasida nom va narx bor, JS siz ham ko'rinadi.
 */
export function ProductInfo({ product, locale, onSale, now, children }: ProductInfoProps) {
  const t = getT(locale);
  const current = onSale && product.salePrice != null ? product.salePrice : product.price;
  const count = stockCount(product.availability);
  // Taymer: aksiya taymeri yoqilgan bo'lsa; aksiyasiz chegirmada — chegirma muddati
  const timerEnd = product.promotion
    ? product.promotion.showTimer
      ? product.promotion.endsAt
      : null
    : product.saleEndsAt;
  const status = (className: string) => (
    <AvailabilityStatus locale={locale} code={product.availability.code} count={count} className={className} />
  );

  return (
    <div className="flex flex-col">
      <h1 className="font-display text-[22px] leading-7 font-extrabold break-words md:text-[34px] md:leading-[42px] md:tracking-[-0.01em]">
        {product.name}
      </h1>
      <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-caption text-muted md:mt-1.5 md:text-sm">
        <span>{t('product.sku', { sku: product.sku })}</span>
        {product.brand && <span>{t('product.brand', { brand: product.brand })}</span>}
        {status('hidden md:inline-flex md:font-semibold')}
      </div>

      <p className="mt-4 flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 md:gap-x-3">
        <span
          className={cn(
            'font-display text-price font-extrabold whitespace-nowrap md:text-4xl md:leading-[44px]',
            onSale ? 'text-sale' : 'text-ink',
          )}
        >
          {onSale && <span className="sr-only">{t('price.current')} </span>}
          {formatPrice(current, locale)}
        </span>
        {onSale && (
          <s className="text-[15px] whitespace-nowrap text-muted md:text-[17px]">
            <span className="sr-only">{t('price.old')} </span>
            {formatPrice(product.price, locale)}
          </s>
        )}
      </p>

      {/* Taymer matni to'q qizil (sale-ink): och qizil fonda oddiy `text-sale` kontrasti 4.5:1 ga yetmaydi */}
      {onSale && timerEnd && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-field bg-sale-soft px-3.5 py-3 md:px-4 [&_[role=timer]]:mt-0 [&_[role=timer]]:text-sm [&_[role=timer]]:font-bold [&_[role=timer]]:text-sale-ink md:[&_[role=timer]]:text-[15px]">
          {product.promotion && (
            <span className="min-w-0 text-sm font-semibold break-words text-sale-ink md:text-[15px]">
              {product.promotion.name}
            </span>
          )}
          <PromoTimer endsAt={timerEnd} serverNow={now} />
        </div>
      )}

      {status('mt-3 md:hidden')}

      {product.shortDescription && (
        <p className="mt-3 text-[15px] leading-6 break-words text-ink-2 md:mt-4">{product.shortDescription}</p>
      )}

      <div className="mt-5 md:mt-6">{children}</div>
    </div>
  );
}
