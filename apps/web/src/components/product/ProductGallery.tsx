'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { ImageIcon, PlayIcon } from '@/components/icons';
import { useT } from '@/i18n/provider';
import type { ProductPhoto } from '@/lib/api/types';
import { cn } from '@/lib/cn';
import { GALLERY_MAIN_SIZES, type ProductVideo } from '@/lib/product';
import { insetFocusRing } from './focus';
import { GalleryLightbox } from './GalleryLightbox';
import { ProductPicture } from './ProductPicture';
import { VideoEmbed } from './VideoEmbed';

const THUMB_SIZES = '96px';

/**
 * Keyingi slaydlar va kichik rasmlar asosiy rasm (LCP) yuklangach chiziladi: aks holda brauzer ularni (lazy bo'lsa
 * ham — galereya qatori lazy-load chegarasi ichida) asosiy rasm bilan bir vaqtda yuklab, tarmoqni bo'lishadi.
 * Asosiy rasm allaqachon yuklangan bo'lsa (kesh) — darhol.
 */
function useAfterMainImage(track: RefObject<HTMLDivElement | null>, enabled: boolean): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    const main = track.current?.querySelector('img');
    const done = () => setReady(true);
    if (!main || main.complete) {
      done();
      return;
    }
    main.addEventListener('load', done, { once: true });
    main.addEventListener('error', done, { once: true });
    return () => {
      main.removeEventListener('load', done);
      main.removeEventListener('error', done);
    };
  }, [track, enabled]);
  return ready;
}

interface ProductGalleryProps {
  images: ProductPhoto[];
  video: ProductVideo | null;
  /** Mahsulot nomi: rasm yo'q bo'lsa alt, video sarlavhasi, kattalashtirish oynasi nomi */
  name: string;
  /** Rasm ustidagi belgi (chegirma «−20%», «Tugagan») — galereya bilan surilmaydi */
  badge?: ReactNode;
}

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
}

/**
 * Mahsulot galereyasi (TZ 4): 10 tagacha rasm va ixtiyoriy video (oxirgi slayd).
 * - Barmoq bilan suriladi (CSS scroll-snap — JS yuklanmasa ham ishlaydi). Surish faqat galereya ichida:
 *   `overscroll-x-contain` — oxirgi rasmdan keyin sahifa yon tomonga siljimaydi, «orqaga» imo-ishorasi ishlamaydi.
 * - «3 / 10» hisoblagich va kichik rasmlar (mobil — pastda qator, desktop — chapda ustun). Bitta slayd bo'lsa —
 *   hisoblagich ham, kichik rasmlar ham yo'q.
 * - Rasm bosilsa — to'liq ekranda kattalashtirish oynasi (`GalleryLightbox`).
 * - Birinchi rasm — sahifaning LCP: darhol, `fetchpriority="high"` bilan; qolganlari lazy.
 */
export function ProductGallery({ images, video, name, badge }: ProductGalleryProps) {
  const t = useT();
  const trackRef = useRef<HTMLDivElement>(null);
  const thumbsRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const [zoomAt, setZoomAt] = useState<number | null>(null);
  const total = images.length + (video ? 1 : 0);
  const multiple = total > 1;
  const restReady = useAfterMainImage(trackRef, multiple);

  // Surilganda faol slayd (kadrga bir marta)
  useEffect(() => {
    const track = trackRef.current;
    if (!track || !multiple) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const width = track.clientWidth;
      if (width) setActive(Math.min(total - 1, Math.max(0, Math.round(track.scrollLeft / width))));
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    track.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      track.removeEventListener('scroll', onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [multiple, total]);

  // Faol kichik rasm ko'rinib tursin (faqat kichik rasmlar qatori suriladi, sahifa emas)
  useEffect(() => {
    const list = thumbsRef.current;
    const thumb = list?.children[active] as HTMLElement | undefined;
    if (!list || !thumb) return;
    list.scrollTo({
      left: thumb.offsetLeft - (list.clientWidth - thumb.offsetWidth) / 2,
      top: thumb.offsetTop - (list.clientHeight - thumb.offsetHeight) / 2,
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
    });
  }, [active]);

  const goTo = useCallback((index: number, instant?: boolean) => {
    const track = trackRef.current;
    if (!track) return;
    setActive(index);
    track.scrollTo({
      left: index * track.clientWidth,
      behavior: instant || prefersReducedMotion() ? 'auto' : 'smooth',
    });
  }, []);

  const closeZoom = useCallback(
    (index: number) => {
      setZoomAt(null);
      goTo(index, true);
      // Fokus oynada oxirgi ko'rilgan rasmga qaytadi (ochilganiga emas) — galereya ham o'sha rasmda
      trackRef.current?.children[index]?.querySelector('button')?.focus({ preventScroll: true });
    },
    [goTo],
  );

  const slideLabel = (index: number) => `${index + 1} / ${total}`;

  return (
    <section
      aria-label={t('product.gallery')}
      aria-roledescription="carousel"
      className={cn(
        'sm:max-md:mx-auto sm:max-md:w-full sm:max-md:max-w-[480px] md:relative',
        // Desktopda chapdagi kichik rasmlar ustuni uchun joy — faqat ular bo'lsa (1 ta rasm yoki faqat video — yo'q)
        multiple && 'md:pl-[94px]',
      )}
    >
      <div className="relative">
        <div
          ref={trackRef}
          className="relative flex aspect-[13/14] snap-x snap-mandatory overflow-x-auto overscroll-x-contain bg-placeholder scrollbar-none sm:rounded-[20px] md:aspect-[8/9]"
        >
          {images.map((image, index) => (
            <div
              key={`${index}:${image.url}`}
              role="group"
              aria-roledescription="slide"
              aria-label={slideLabel(index)}
              className="relative h-full w-full shrink-0 snap-start snap-always"
            >
              <button
                type="button"
                aria-label={total > 1 ? `${t('product.zoom')}: ${slideLabel(index)}` : t('product.zoom')}
                onClick={() => setZoomAt(index)}
                className={cn('relative block size-full cursor-zoom-in', insetFocusRing)}
              >
                {index === 0 || restReady ? (
                  <ProductPicture
                    image={image}
                    alt={image.alt || name}
                    sizes={GALLERY_MAIN_SIZES}
                    priority={index === 0}
                    className="size-full object-cover"
                  />
                ) : (
                  // JS siz ham galereya suriladi (scroll-snap) — rasmlar `<noscript>` dan
                  <noscript>
                    <ProductPicture
                      image={image}
                      alt={image.alt || name}
                      sizes={GALLERY_MAIN_SIZES}
                      className="size-full object-cover"
                    />
                  </noscript>
                )}
              </button>
            </div>
          ))}
          {video && (
            <div
              role="group"
              aria-roledescription="slide"
              aria-label={`${slideLabel(images.length)} — ${t('product.video')}`}
              className="relative h-full w-full shrink-0 snap-start snap-always"
            >
              <VideoEmbed
                video={video}
                title={name}
                playLabel={t('product.playVideo')}
                // Rasm yo'q — video muqovasi birinchi ekrandagi asosiy rasm (LCP)
                priority={images.length === 0}
                className="size-full"
              />
            </div>
          )}
          {total === 0 && (
            <div
              role="img"
              aria-label={name}
              className="flex h-full w-full shrink-0 items-center justify-center text-placeholder-ink"
            >
              <ImageIcon size={56} strokeWidth={1.3} />
            </div>
          )}
        </div>

        {badge && (
          <div className="pointer-events-none absolute top-3.5 left-4 md:top-[18px] md:left-[18px]">{badge}</div>
        )}
        {multiple && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute right-4 bottom-3.5 flex h-[26px] items-center rounded-full bg-ink/72 px-2.5 text-xs font-semibold text-white tabular-nums md:right-[18px] md:bottom-[18px] md:h-7 md:px-3 md:text-[13px]"
          >
            {slideLabel(active)}
          </span>
        )}
      </div>

      {multiple && (
        <div
          ref={thumbsRef}
          className="relative flex gap-2 overflow-x-auto overscroll-x-contain px-4 pt-3 scrollbar-none sm:px-0 md:absolute md:inset-y-0 md:left-0 md:w-20 md:flex-col md:gap-2.5 md:overflow-x-hidden md:overflow-y-auto md:overscroll-y-contain md:p-0"
        >
          {images.map((image, index) => (
            <Thumb
              key={`${index}:${image.url}`}
              label={t('product.slide', { n: index + 1 })}
              active={active === index}
              onClick={() => goTo(index)}
            >
              {restReady ? (
                <ProductPicture image={image} alt="" sizes={THUMB_SIZES} className="size-full object-cover" />
              ) : (
                <noscript>
                  <ProductPicture image={image} alt="" sizes={THUMB_SIZES} className="size-full object-cover" />
                </noscript>
              )}
            </Thumb>
          ))}
          {video && (
            <Thumb label={t('product.video')} active={active === images.length} onClick={() => goTo(images.length)}>
              <span className="flex size-full items-center justify-center bg-ink text-white">
                <PlayIcon size={22} />
              </span>
            </Thumb>
          )}
        </div>
      )}

      {zoomAt !== null && images.length > 0 && (
        <GalleryLightbox
          images={images}
          name={name}
          initialIndex={Math.min(zoomAt, images.length - 1)}
          onClose={closeZoom}
        />
      )}
    </section>
  );
}

function Thumb({
  label,
  active,
  onClick,
  children,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-current={active ? 'true' : undefined}
      onClick={onClick}
      className={cn(
        // Ro'yxat surilganda tashqi fokus chizig'i kesilmasin — ichkariga chiziladi
        'relative size-[60px] shrink-0 overflow-hidden rounded-field bg-placeholder focus-visible:outline-offset-[-2px] md:h-24 md:w-20',
        // Faol — 2 px to'q chegara (maket), qolganlari — nozik chiziq
        active
          ? 'after:absolute after:inset-0 after:rounded-field after:border-2 after:border-ink'
          : 'after:absolute after:inset-0 after:rounded-field after:border after:border-line',
      )}
    >
      {children}
    </button>
  );
}
