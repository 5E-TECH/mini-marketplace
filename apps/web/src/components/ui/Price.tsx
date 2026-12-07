import { getT } from '@/i18n';
import type { Locale } from '@/i18n/config';
import { cn } from '@/lib/cn';
import { formatNumber, formatPrice } from '@/lib/format';

interface PriceProps {
  locale: Locale;
  /** Asl narx */
  price: number;
  /** Chegirmali narx; bo'lsa — qizil, asl narx chizilgan holda yonida */
  salePrice?: number | null;
  /** `lg` — detail sahifa (28/36), `md` — 16 px, `card` — mahsulot kartochkasi (mobil 16 px, desktop 18 px) */
  size?: 'lg' | 'md' | 'card';
  className?: string;
}

/** Narx: chegirma bo'lsa narx qizil, eski narx chizilgan (UI-kit). */
export function Price({ locale, price, salePrice, size = 'md', className }: PriceProps) {
  const onSale = salePrice != null && salePrice < price;
  const current = onSale ? salePrice : price;
  const t = getT(locale);
  return (
    <span className={cn('inline-flex flex-wrap items-baseline gap-x-2', className)}>
      <span
        className={cn(
          'font-display font-extrabold whitespace-nowrap',
          size === 'lg' ? 'text-price' : 'text-base',
          size === 'card' && 'md:text-lg',
          onSale ? 'text-sale' : 'text-ink',
        )}
      >
        {/* <s> ni ekran o'quvchilar aytmaydi: qaysi narx joriy, qaysi eski — yashirin matn bilan */}
        {onSale && <span className="sr-only">{t('price.current')} </span>}
        {formatPrice(current, locale)}
      </span>
      {onSale && (
        <s
          className={cn(
            'whitespace-nowrap text-muted',
            size === 'lg' ? 'text-base' : 'text-xs',
            size === 'card' && 'md:text-[13px]',
          )}
        >
          <span className="sr-only">{t('price.old')} </span>
          {formatNumber(price)}
        </s>
      )}
    </span>
  );
}
