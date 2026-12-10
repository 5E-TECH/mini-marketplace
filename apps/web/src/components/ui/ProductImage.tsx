import Image from 'next/image';
import type { ReactNode } from 'react';
import { ImageIcon } from '@/components/icons';
import { ProductPicture } from '@/components/product/ProductPicture';
import { cn } from '@/lib/cn';
import type { ProductImage as ProductImageData } from '@/lib/api/types';

interface ProductImageProps {
  image: ProductImageData | null;
  /** Rasm bo'lmasa yoki alt bo'sh bo'lsa ishlatiladigan tavsif */
  alt: string;
  /** `next/image` uchun: qaysi kenglikda ko'rinadi */
  sizes?: string;
  /** Birinchi ekrandagi rasm (LCP): lazy emas, yuqori ustuvorlik bilan oldindan yuklanadi */
  priority?: boolean;
  className?: string;
  dimmed?: boolean;
  children?: ReactNode;
}

/**
 * Mahsulot rasmi 4:5 nisbatda, burchaklar 14 px.
 * Rasm yo'q bo'lsa — o'rnini bosuvchi fon va belgi (sahifa «buzilgan»dek ko'rinmaydi).
 */
export function ProductImage({
  image,
  alt,
  sizes = '(min-width: 1200px) 280px, (min-width: 600px) 33vw, 50vw',
  priority,
  className,
  dimmed,
  children,
}: ProductImageProps) {
  return (
    <div className={cn('relative aspect-[4/5] overflow-hidden rounded-card bg-placeholder', className)}>
      {image?.sources?.length ? (
        // API siqqan AVIF/WebP — Next optimizatorisiz (lokal/ichki media serverida u o'chiq, asl fayl ketardi)
        <ProductPicture
          image={{ url: image.url, width: image.width, height: image.height, sources: image.sources }}
          alt={image.alt || alt}
          sizes={sizes}
          priority={priority}
          className={cn('absolute inset-0 h-full w-full object-cover', dimmed && 'opacity-60')}
        />
      ) : image ? (
        <Image
          src={image.url}
          alt={image.alt || alt}
          fill
          sizes={sizes}
          priority={priority}
          // Next 16 `priority` faqat lazy'ni olib tashlaydi va preload qiladi — ustuvorlikni alohida beramiz
          fetchPriority={priority ? 'high' : undefined}
          className={cn('object-cover', dimmed && 'opacity-60')}
        />
      ) : (
        <div
          role="img"
          aria-label={alt}
          className="flex h-full w-full items-center justify-center text-placeholder-ink"
        >
          <ImageIcon size={36} />
        </div>
      )}
      {children}
    </div>
  );
}
