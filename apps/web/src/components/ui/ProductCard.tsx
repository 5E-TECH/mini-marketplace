import Link from 'next/link';
import { getT } from '@/i18n';
import { localePath, type Locale } from '@/i18n/config';
import type { ProductCardData } from '@/lib/api/types';
import { cn } from '@/lib/cn';
import { formatDiscount } from '@/lib/format';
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

/** Bitta belgi: avval chegirma, keyin «Tugagan», «Yangi», «Xit». */
function CardBadge({ product, locale }: { product: ProductCardData; locale: Locale }) {
  const t = getT(locale);
  if (product.availability.code === 'OUT_OF_STOCK') {
    return (
      <Badge variant="out" size="sm">
        {t('badge.outOfStock')}
      </Badge>
    );
  }
  if (product.discountPercent) {
    return (
      <Badge variant="sale" size="sm">
        {formatDiscount(product.discountPercent)}
      </Badge>
    );
  }
  if (product.isNew) {
    return (
      <Badge variant="new" size="sm">
        {t('badge.new')}
      </Badge>
    );
  }
  if (product.isHit) {
    return (
      <Badge variant="hit" size="sm">
        {t('badge.hit')}
      </Badge>
    );
  }
  return null;
}

/**
 * Mahsulot kartochkasi (katalog, bosh sahifa, qidiruv): rasm 4:5, nom 2 qatorgacha, narx.
 * Chegirma bo'lsa narx qizil, eski narx chizilgan.
 */
export function ProductCard({ product, locale, priority, sizes, className }: ProductCardProps) {
  const t = getT(locale);
  const outOfStock = product.availability.code === 'OUT_OF_STOCK';
  return (
    <Link
      href={localePath(locale, `/product/${product.slug}`)}
      className={cn('group flex min-w-0 flex-col gap-2 text-ink no-underline hover:text-ink', className)}
    >
      <ProductImage
        image={product.image}
        alt={t('common.productImage', { name: product.name })}
        priority={priority}
        sizes={sizes}
        dimmed={outOfStock}
      >
        <span className="absolute top-2.5 left-2.5">
          <CardBadge product={product} locale={locale} />
        </span>
      </ProductImage>
      <span className="line-clamp-2 text-sm leading-5 font-medium group-hover:underline">{product.name}</span>
      <Price locale={locale} price={product.price} salePrice={product.salePrice} />
    </Link>
  );
}
