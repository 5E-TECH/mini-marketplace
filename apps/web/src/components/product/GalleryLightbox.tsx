'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { ChevronLeftIcon, ChevronRightIcon, CloseIcon, ZoomInIcon, ZoomOutIcon } from '@/components/icons';
import { useT } from '@/i18n/provider';
import type { ProductPhoto } from '@/lib/api/types';
import { cn } from '@/lib/cn';
import { insetFocusRing } from './focus';
import { ProductPicture } from './ProductPicture';

/** Kattalashtirish darajasi: ekranga sig'gan o'lchamdan necha barobar */
export const ZOOM_SCALE = 2.5;

/** Tarix yozuvidagi belgi: telefonning «Orqaga» tugmasi oynani yopadi, sahifadan chiqmaydi (FE-04 FilterSheet kabi) */
export const LIGHTBOX_HISTORY_KEY = 'nafisLightbox';

const historyState = () => window.history.state as Record<string, unknown> | null;
/** Har ochilishning o'z belgisi (bir soniyada qayta ochilsa ham farq qiladi) */
let entrySeq = 0;

interface GalleryLightboxProps {
  images: ProductPhoto[];
  name: string;
  initialIndex: number;
  /** Yopilganda — oxirgi ko'rilgan rasm (galereya shu rasmga o'tadi) */
  onClose: (index: number) => void;
}

interface Zoom {
  index: number;
  /** Bosilgan nuqta rasmning qayerida (0–1) — kattalashgach shu joy markazda bo'ladi */
  x: number;
  y: number;
}

const iconButton =
  'flex size-11 shrink-0 items-center justify-center rounded-full bg-surface text-ink transition-colors duration-150 hover:bg-line-soft';

/**
 * Rasmlarni to'liq ekranda ko'rish (`<dialog>`: fokus ichida qoladi, Esc yopadi, orqa fon bosilmaydi).
 * Barmoq bilan suriladi; rasm (yoki «+» tugmasi) bosilsa — 2.5 barobar kattalashadi, bosilgan joy markazda,
 * barmoq bilan suriladi (faqat rasm ichida, galereya joyidan qimirlamaydi). Yana bosilsa — asl holiga qaytadi.
 * Desktopda ‹ › tugmalari va ←/→ tugmalari ishlaydi.
 */
export function GalleryLightbox({ images, name, initialIndex, onClose }: GalleryLightboxProps) {
  const t = useT();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(initialIndex);
  const [zoomState, setZoom] = useState<Zoom | null>(null);
  // Yuklanmagan (xato bergan) rasmlar — ularni kattalashtirib bo'lmaydi. Tugmalar `aria-disabled`, `disabled` emas:
  // ochilganda fokus «+» da turadi, `disabled` bo'lsa fokus oynadan yo'qolardi
  const [failed, setFailed] = useState<ReadonlySet<number>>(() => new Set());
  // Boshqa rasmga o'tilsa kattalashtirish amal qilmaydi
  const zoom = zoomState?.index === active && !failed.has(active) ? zoomState : null;
  const total = images.length;
  const entryToken = useRef<string | null>(null);

  /** Hozir shu oynaning tarix yozuvidamizmi */
  const onEntry = useCallback(
    () => entryToken.current !== null && historyState()?.[LIGHTBOX_HISTORY_KEY] === entryToken.current,
    [],
  );

  /** ×, Esc: tarixdagi oyna yozuvi olib tashlanadi (`popstate` oynani yopadi) */
  const requestClose = useCallback(() => {
    if (onEntry()) window.history.back();
    else dialogRef.current?.close();
  }, [onEntry]);

  // Ochilish: modal, boshlang'ich rasmga darhol o'tadi; sahifa orqada surilmaydi
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    const track = trackRef.current;
    if (!dialog || !track) return;
    if (!dialog.open) dialog.showModal();
    // Ichki brauzerda (Instagram, Telegram) «Orqaga» sahifani yoki brauzerni yopmasin — avval oyna yopiladi
    if (!onEntry()) {
      entryToken.current = `${Date.now()}:${++entrySeq}`;
      window.history.pushState({ ...historyState(), [LIGHTBOX_HISTORY_KEY]: entryToken.current }, '');
    }
    track.scrollLeft = initialIndex * track.clientWidth;
    const root = document.documentElement;
    const previous = root.style.overflow;
    root.style.overflow = 'hidden';
    return () => {
      root.style.overflow = previous;
    };
  }, [initialIndex, onEntry]);

  // «Orqaga» (telefon tugmasi, iOS surish imo-ishorasi yoki brauzer) — oyna yopiladi, sahifa o'z joyida qoladi
  useEffect(() => {
    const onPopState = () => {
      if (!onEntry()) dialogRef.current?.close();
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [onEntry]);

  // Oyna yopildi (`close` hodisasi) — galereya oxirgi ko'rilgan rasmga o'tadi. Tarix orqali yopilmagan bo'lsa
  // (brauzer oynani o'zi yopdi) — ortiqcha yozuv olib tashlanadi
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const handle = () => {
      if (onEntry()) window.history.back();
      entryToken.current = null;
      onClose(active);
    };
    dialog.addEventListener('close', handle);
    return () => dialog.removeEventListener('close', handle);
  }, [onClose, active, onEntry]);

  // Surilganda faol rasm
  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const width = track.clientWidth;
      if (!width) return;
      const index = Math.min(total - 1, Math.max(0, Math.round(track.scrollLeft / width)));
      setActive(index);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    track.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      track.removeEventListener('scroll', onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [total]);

  const goTo = useCallback((index: number) => {
    const track = trackRef.current;
    if (!track) return;
    setZoom(null);
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    track.scrollTo({ left: index * track.clientWidth, behavior: reduced ? 'auto' : 'smooth' });
  }, []);

  const prev = () => goTo(Math.max(0, active - 1));
  const next = () => goTo(Math.min(total - 1, active + 1));

  const toggleZoom = (index: number, x = 0.5, y = 0.5) => {
    if (failed.has(index)) return;
    setZoom((current) => (current?.index === index ? null : { index, x, y }));
  };

  const onImageClick = (event: MouseEvent<HTMLButtonElement>, index: number) => {
    const rect = event.currentTarget.getBoundingClientRect();
    // Klaviaturadan bosilganda (Enter) koordinata yo'q — markaz
    const x = event.detail && rect.width ? (event.clientX - rect.left) / rect.width : 0.5;
    const y = event.detail && rect.height ? (event.clientY - rect.top) / rect.height : 0.5;
    toggleZoom(index, Math.min(1, Math.max(0, x)), Math.min(1, Math.max(0, y)));
  };

  return (
    <dialog
      ref={dialogRef}
      aria-label={name}
      onCancel={(event) => {
        event.preventDefault();
        requestClose();
      }}
      onKeyDown={(event) => {
        if (event.key === 'ArrowLeft') prev();
        else if (event.key === 'ArrowRight') next();
      }}
      className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none overflow-hidden bg-white p-0 text-ink backdrop:bg-ink/60"
    >
      <div className="flex h-full flex-col">
        <div className="flex shrink-0 items-center gap-2 px-2 pt-[env(safe-area-inset-top)] md:px-4">
          <span
            aria-live="polite"
            className="flex h-14 min-w-0 flex-1 items-center px-2 text-sm font-semibold tabular-nums md:h-16"
          >
            {active + 1} / {total}
          </span>
          <button
            type="button"
            aria-label={zoom ? t('product.zoomOut') : t('product.zoomIn')}
            aria-pressed={zoom !== null}
            onClick={() => toggleZoom(active)}
            aria-disabled={failed.has(active) || undefined}
            className={cn(iconButton, 'aria-disabled:cursor-default aria-disabled:opacity-40')}
          >
            {zoom ? <ZoomOutIcon size={22} /> : <ZoomInIcon size={22} />}
          </button>
          <button type="button" aria-label={t('common.close')} onClick={requestClose} className={iconButton}>
            <CloseIcon size={20} />
          </button>
        </div>

        <div className="relative min-h-0 flex-1">
          <div
            ref={trackRef}
            className={cn(
              'flex h-full snap-x snap-mandatory overscroll-x-contain scrollbar-none',
              // Kattalashganda barmoq rasm ichida suriladi, galereya qimirlamaydi
              zoom ? 'relative overflow-x-hidden' : 'relative overflow-x-auto',
            )}
          >
            {images.map((image, index) => (
              <LightboxSlide
                key={`${index}:${image.url}`}
                image={image}
                alt={image.alt || name}
                label={`${index + 1} / ${total}`}
                zoom={zoom?.index === index ? zoom : null}
                zoomLabel={zoom?.index === index ? t('product.zoomOut') : t('product.zoomIn')}
                failed={failed.has(index)}
                onClick={(event) => onImageClick(event, index)}
                onError={() => setFailed((current) => new Set(current).add(index))}
              />
            ))}
          </div>
          {total > 1 && (
            <>
              <button
                type="button"
                aria-label={t('product.prevImage')}
                onClick={prev}
                disabled={active === 0}
                className={cn(
                  iconButton,
                  'absolute top-1/2 left-4 hidden -translate-y-1/2 disabled:opacity-40 md:flex',
                )}
              >
                <ChevronLeftIcon size={22} />
              </button>
              <button
                type="button"
                aria-label={t('product.nextImage')}
                onClick={next}
                disabled={active === total - 1}
                className={cn(
                  iconButton,
                  'absolute top-1/2 right-4 hidden -translate-y-1/2 disabled:opacity-40 md:flex',
                )}
              >
                <ChevronRightIcon size={22} />
              </button>
            </>
          )}
        </div>
      </div>
    </dialog>
  );
}

function LightboxSlide({
  image,
  alt,
  label,
  zoom,
  zoomLabel,
  failed,
  onClick,
  onError,
}: {
  image: ProductPhoto;
  alt: string;
  label: string;
  zoom: Zoom | null;
  zoomLabel: string;
  failed: boolean;
  onClick: (event: MouseEvent<HTMLButtonElement>) => void;
  onError: () => void;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  // API rasm o'lchamini bermasa (Media.width/height — null bo'lishi mumkin) — yuklangan rasmning o'zidan.
  // Faqat birinchi yuklanish: keyin kattaroq variant kelsa, o'lcham qayta hisoblanmaydi (surilgan joy saqlanadi)
  const [loaded, setLoaded] = useState<{ width: number; height: number } | null>(null);
  // Faqat nisbat kerak: ikkala o'lcham bir manbadan (API yoki rasm), aralashtirilmaydi
  const natural = image.width && image.height ? { width: image.width, height: image.height } : loaded;
  const naturalWidth = natural?.width ?? 0;
  const naturalHeight = natural?.height ?? 0;

  // Kattalashganda: rasm ekranga sig'gan o'lchamidan 2.5 barobar, bosilgan nuqta markazga suriladi.
  // O'lcham hali noma'lum (rasm yuklanmoqda) — kutadi: yuklangach (`onLoad`) effekt qayta ishlaydi
  useLayoutEffect(() => {
    const box = boxRef.current;
    if (!zoom || !box) {
      setSize(null);
      return;
    }
    if (!naturalWidth || !naturalHeight) return;
    const fit = Math.min(box.clientWidth / naturalWidth, box.clientHeight / naturalHeight);
    const width = Math.round(naturalWidth * fit * ZOOM_SCALE);
    const height = Math.round(naturalHeight * fit * ZOOM_SCALE);
    setSize({ width, height });
    // O'lcham DOM ga tushgach — bosilgan joyni markazga
    requestAnimationFrame(() => {
      box.scrollLeft = zoom.x * width - box.clientWidth / 2;
      box.scrollTop = zoom.y * height - box.clientHeight / 2;
    });
  }, [zoom, naturalWidth, naturalHeight]);

  const zoomed = zoom !== null && size !== null;
  return (
    <div
      ref={boxRef}
      role="group"
      aria-roledescription="slide"
      aria-label={label}
      className={cn(
        'flex h-full w-full shrink-0 snap-center snap-always',
        zoomed ? 'relative overflow-auto overscroll-contain' : 'overflow-hidden',
      )}
    >
      <button
        type="button"
        aria-label={zoomLabel}
        onClick={onClick}
        aria-disabled={failed || undefined}
        style={zoomed ? { width: size.width, height: size.height } : undefined}
        className={cn(
          'relative m-auto block shrink-0',
          insetFocusRing,
          zoomed ? 'cursor-zoom-out' : 'size-full cursor-zoom-in aria-disabled:cursor-default',
        )}
      >
        <ProductPicture
          image={image}
          alt={alt}
          sizes={zoomed ? `${size.width}px` : '100vw'}
          withOriginal
          className={cn('size-full', zoomed ? 'object-cover' : 'object-contain')}
          onLoad={(event) => {
            const { naturalWidth: width, naturalHeight: height } = event.currentTarget;
            if (width && height) setLoaded((current) => current ?? { width, height });
          }}
          onError={onError}
        />
      </button>
    </div>
  );
}
