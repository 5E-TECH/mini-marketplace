'use client';

import { useEffect, useRef, useState, type RefObject } from 'react';
import { CloseIcon, MapMarkerIcon, MapPinIcon } from '@/components/icons';
import { buttonClass } from '@/components/ui/Button';
import { useLocale, useT } from '@/i18n/provider';
import { cn } from '@/lib/cn';
import { mapLinks } from '@/lib/static-page';

/** Xarita yuklanguncha (yoki yuklanmasa) ko'rinadigan chizma — DesktopContact dagi kabi, faqat bezak */
function MapPlaceholder({ label }: { label: string }) {
  const road = 'absolute bg-white';
  const lane = 'absolute bg-map-road';
  return (
    <div aria-hidden="true" className="absolute inset-0 overflow-hidden bg-map">
      <span className="absolute top-[9%] left-[7%] h-[30%] w-[30%] rounded-[16px] bg-map-park" />
      <span className="absolute top-[12%] right-[8%] h-[22%] w-[22%] rounded-btn-sm bg-map-block" />
      <span className="absolute top-[64%] -right-[12%] h-[30px] w-[72%] -rotate-12 bg-map-water" />
      <span className={cn(road, 'top-[47%] -right-[5%] -left-[5%] h-3.5 -rotate-6')} />
      <span className={cn(road, '-top-[5%] -bottom-[5%] left-[52%] w-3 rotate-8')} />
      <span className={cn(lane, 'top-[24%] right-0 left-0 h-1.5 rotate-4')} />
      <span className={cn(lane, 'top-0 bottom-0 left-[24%] w-1.5 -rotate-4')} />
      <span className={cn(lane, 'top-[80%] right-0 left-0 h-1.5 -rotate-2')} />
      <span className={cn(lane, 'top-0 bottom-0 left-[80%] w-1.5 rotate-3')} />
      <span className="absolute top-[46%] left-[54%] flex -translate-x-1/2 -translate-y-full flex-col items-center gap-0.5">
        <span className="rounded-[10px] bg-ink px-2.5 py-1.5 text-caption font-semibold whitespace-nowrap text-white shadow-toast">
          {label}
        </span>
        <MapMarkerIcon className="fill-sale stroke-white" />
      </span>
    </div>
  );
}

/**
 * Yandex vidjeti bundan kichik oynada manzilni tanlamaydi: nuqta ham, manzil kartasi ham chiqmaydi, faqat
 * «10 topildi» (tekshirildi: 472×360 va 340×440 — yo'q, 472×400 va 480×468 — bor). Shuning uchun iframe kamida
 * shu o'lchamda chiziladi va joyiga kichraytiriladi (`scale`).
 */
const WIDGET_MIN = { width: 480, height: 420 } as const;

interface FrameBox {
  width: number;
  height: number;
  scale: number;
}

/** Xarita maydoni o'lchami bo'yicha iframe o'lchami va masshtabi; o'lchanmaguncha `null` (iframe chizilmaydi) */
function useFrameBox(ref: RefObject<HTMLElement | null>): FrameBox | null {
  const [box, setBox] = useState<FrameBox | null>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const measure = () => {
      const { width, height } = node.getBoundingClientRect();
      if (!width || !height) return;
      const scale = Math.min(1, width / WIDGET_MIN.width, height / WIDGET_MIN.height);
      const next = { width: Math.ceil(width / scale), height: Math.ceil(height / scale), scale };
      setBox((prev) =>
        prev && prev.width === next.width && prev.height === next.height && prev.scale === next.scale ? prev : next,
      );
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [ref]);
  return box;
}

/**
 * Do'kon xaritasi (Aloqa): Yandex vidjeti do'kon manzilini o'zi topadi va nuqta qo'yadi
 * (sozlamalarda koordinata yo'q).
 *
 * - Sahifa surilishini ushlab qolmaydi: xarita ustida shaffof tugma turadi, barmoq/g'ildirak sahifani suradi.
 *   Bosilgandan keyin xarita ishlaydi; «×», Escape yoki sichqoncha chiqib ketsa — yana sahifa suriladi.
 * - Manzil, «Xaritada ochish» (Yandex) va «Google xaritada» — xarita ostida: nuqtani yopmaydi va xarita
 *   yuklanmasa ham (internet sekin, Yandex bloklangan, JavaScript o'chiq) ko'rinadi. O'rnida — chizma.
 * - Iframe sahifa ochilgandan keyin, o'lchami aniq bo'lganda va ekranga yaqinlashganda yuklanadi.
 */
export function ShopMap({ address, name }: { address: string; name: string }) {
  const t = useT();
  const locale = useLocale();
  const [active, setActive] = useState(false);
  const area = useRef<HTMLDivElement>(null);
  const box = useFrameBox(area);
  // Tugma almashganda fokus yo'qolmasin: yoqilganda — «×» ga, o'chirilganda — xarita tugmasiga
  const activateButton = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const moveFocus = useRef(false);
  const toggle = (next: boolean, focus = true) => {
    moveFocus.current = focus;
    setActive(next);
  };
  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    (active ? closeButton : activateButton).current?.focus();
  }, [active]);
  const links = mapLinks(address, locale);

  return (
    <figure
      className="m-0 flex flex-[1_1_420px] flex-col overflow-hidden rounded-panel border border-line"
      onPointerLeave={(event) => {
        // Fokus xaritada bo'lsa (klaviatura) — xarita tugmasiga qaytadi, bo'lmasa joyida qoladi
        if (event.pointerType === 'mouse' && active) toggle(false, !!area.current?.contains(document.activeElement));
      }}
    >
      <div ref={area} className="group relative min-h-[300px] flex-1 overflow-hidden md:min-h-[360px]">
        <MapPlaceholder label={t('staticPage.mapPin', { name })} />
        {box && (
          <iframe
            src={links.embed}
            title={t('staticPage.mapTitle', { address })}
            loading="lazy"
            referrerPolicy="strict-origin-when-cross-origin"
            style={{ width: box.width, height: box.height, transform: `scale(${box.scale})` }}
            className={cn('absolute top-0 left-0 origin-top-left border-0', !active && 'pointer-events-none')}
          />
        )}

        {active ? (
          <button
            ref={closeButton}
            type="button"
            onClick={() => toggle(false)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') toggle(false);
            }}
            aria-label={t('staticPage.mapDeactivate')}
            className="absolute top-3 right-3 flex size-11 items-center justify-center rounded-full bg-white text-ink shadow-toast hover:bg-surface"
          >
            <CloseIcon size={20} />
          </button>
        ) : (
          // Butun xarita ustidagi tugma: bosilsa xarita ishlaydi, surilsa — sahifa suriladi. Yozuv sichqoncha
          // ustida yoki klaviatura fokusida chiqadi; telefonda doim turganda Yandex manzil kartasini yopardi
          <button
            ref={activateButton}
            type="button"
            onClick={() => toggle(true)}
            className="absolute inset-0 flex items-start justify-center bg-transparent p-3"
          >
            <span
              className={cn(
                'rounded-full bg-ink/80 px-3.5 py-2 text-caption font-semibold text-white transition-opacity',
                'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100',
              )}
            >
              {t('staticPage.mapActivate')}
            </span>
          </button>
        )}
      </div>

      <figcaption className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-t border-line bg-white p-3.5 md:px-4">
        <span className="flex min-w-0 flex-[1_1_200px] flex-col gap-0.5">
          <span className="text-caption text-muted">{t('staticPage.address')}</span>
          <span className="text-[15px] leading-[22px] font-semibold break-words text-ink">{address}</span>
          <a
            href={links.google}
            target="_blank"
            rel="noopener noreferrer"
            className="relative self-start text-xs leading-[18px] font-medium text-muted underline underline-offset-2 after:absolute after:-inset-x-1 after:-inset-y-[13px] hover:text-ink"
          >
            {t('staticPage.openInGoogle')}
            <span className="sr-only"> ({t('staticPage.newTab')})</span>
          </a>
        </span>
        <a
          href={links.yandex}
          target="_blank"
          rel="noopener noreferrer"
          className={buttonClass({ size: 'md' }, 'grow sm:grow-0')}
        >
          <MapPinIcon size={18} />
          {t('staticPage.openInMap')}
          <span className="sr-only"> ({t('staticPage.newTab')})</span>
        </a>
      </figcaption>
    </figure>
  );
}
