import type { ReactEventHandler } from 'react';
import type { SiteImage } from '@/lib/api/types';

interface ProductPictureProps {
  image: SiteImage;
  alt: string;
  /** Rasm chiziladigan en (`srcset` dan to'g'ri nusxa tanlanadi) */
  sizes: string;
  /** Birinchi ekrandagi rasm (LCP): darhol, yuqori ustuvorlik bilan */
  priority?: boolean;
  /** Kattalashtirilgan ko'rinish: asl fayl ham eng katta nomzod sifatida qo'shiladi */
  withOriginal?: boolean;
  className?: string;
  onLoad?: ReactEventHandler<HTMLImageElement>;
  onError?: ReactEventHandler<HTMLImageElement>;
}

/**
 * Mahsulot rasmi `<picture>` bilan: AVIF, keyin WebP (400–1600 px), bo'lmasa asl fayl.
 * next/image ishlatilmaydi — API o'zi siqilgan variantlarni beradi (lokal MinIO'da Next optimizatori o'chiq,
 * u holda telefon 1–3 MB lik asl rasmni yuklardi). O'lchami ma'lum bo'lsa `width/height` — sakrash yo'q.
 */
export function ProductPicture({
  image,
  alt,
  sizes,
  priority,
  withOriginal,
  className,
  onLoad,
  onError,
}: ProductPictureProps) {
  const original = withOriginal && image.width ? `, ${image.url} ${image.width}w` : '';
  return (
    <picture>
      {image.sources.map((source) => (
        <source key={source.type} type={source.type} srcSet={`${source.srcset}${original}`} sizes={sizes} />
      ))}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={image.url}
        alt={alt}
        width={image.width ?? undefined}
        height={image.height ?? undefined}
        loading={priority ? 'eager' : 'lazy'}
        fetchPriority={priority ? 'high' : undefined}
        decoding={priority ? 'sync' : 'async'}
        draggable={false}
        className={className}
        onLoad={onLoad}
        onError={onError}
      />
    </picture>
  );
}
