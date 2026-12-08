import Link from 'next/link';
import { getT } from '@/i18n';
import { localePath, type Locale } from '@/i18n/config';
import type { ProductCardData } from '@/lib/api/types';
import { cn } from '@/lib/cn';
import { formatDiscount } from '@/lib/format';
import { isSaleActive } from '@/lib/sale';
import { Badge } from './Badge';
import { Price } from './Price';
import { ProductImage } from './ProductImage';

interface ProductCardProps {
  product: ProductCardData;
  locale: Locale;
  /** Birinchi ekrandagi kartochkalar uchun (rasm darhol yuklanadi) */
  priority?: boolean;
  sizes?: string;
  className?: string;
}

/** Tor kartochka (< 162 px): narx joyi 2 qator — `ProductCardSkeleton` dagi narx qatori bilan bir xil shart */
export const NARROW_CARD_PRICE = '@max-[162px]:min-h-10 @max-[162px]:content-start';

// Desktop maketida belgi kattaroq: 28 px, 13 px matn
const badgeClass = 'md:h-7 md:px-2.5 md:text-[13px]';

/** Bitta belgi: «Tugagan», keyin chegirma (faqat amaldagi), «Yangi», «Xit». */
function CardBadge({ product, locale, onSale }: { product: ProductCardData; locale: Locale; onSale: boolean }) {
  const t = getT(locale);
  if (product.availability.code === 'OUT_OF_STOCK') {
    return (
      <Badge variant="out" size="sm" className={badgeClass}>
        {t('badge.outOfStock')}
      </Badge>
    );
  }
  if (onSale && product.discountPercent) {
    return (
      <Badge variant="sale" size="sm" className={badgeClass}>
        {formatDiscount(product.discountPercent)}
      </Badge>
    );
  }
  if (product.isNew) {
    return (
      <Badge variant="new" size="sm" className={badgeClass}>
        {t('badge.new')}
      </Badge>
    );
  }
  if (product.isHit) {
    return (
      <Badge variant="hit" size="sm" className={badgeClass}>
        {t('badge.hit')}
      </Badge>
    );
  }
  return null;
}

/**
 * Mahsulot kartochkasi (katalog, bosh sahifa, qidiruv): rasm 4:5, nom 2 qatorgacha, narx.
 * Chegirma bo'lsa narx qizil, eski narx chizilgan. Chegirma muddati o'tgan bo'lsa (API uni ~30 soniya
 * qaytarib turadi) — oddiy narx, chegirma belgisisiz. Desktopda (≥ 900 px) maketdagidek kattaroq.
 */
export function ProductCard({ product, locale, priority, sizes, className }: ProductCardProps) {
  const t = getT(locale);
  const outOfStock = product.availability.code === 'OUT_OF_STOCK';
  const onSale = isSaleActive(product);
  return (
    <Link
      href={localePath(locale, `/product/${product.slug}`)}
      // `@container` — narx qatori kartochka eniga qarab (pastda)
      className={cn(
        'group @container flex min-w-0 flex-col gap-2 text-ink no-underline hover:text-ink md:gap-2.5',
        className,
      )}
    >
      <ProductImage
        image={product.image}
        alt={t('common.productImage', { name: product.name })}
        priority={priority}
        sizes={sizes}
        dimmed={outOfStock}
        className="md:rounded-[18px]"
      >
        <span className="absolute top-2.5 left-2.5 md:top-3.5 md:left-3.5">
          <CardBadge product={product} locale={locale} onSale={onSale} />
        </span>
      </ProductImage>
      {/* Nom joyi doim 2 qator (maket: 40 px) — qatordagi kartochkalar narxi bir chiziqda */}
      <span className="line-clamp-2 min-h-10 text-sm leading-5 font-medium group-hover:underline md:min-h-11 md:text-[15px] md:leading-[22px]">
        {product.name}
      </span>
      {/*
       * Tor kartochkada (mobil qator 156 px, 360 px dagi to'r) chegirmali narx 2 qatorga o'tadi — narx joyi u yerda doim
       * 2 qator (40 px): kartochka balandligi narxga bog'liq emas, skeleton bilan bir xil (`ProductCardSkeleton`)
       */}
      <Price
        locale={locale}
        price={product.price}
        salePrice={onSale ? product.salePrice : null}
        size="card"
        className={NARROW_CARD_PRICE}
      />
    </Link>
  );
}
