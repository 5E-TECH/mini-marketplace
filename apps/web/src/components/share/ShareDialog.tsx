'use client';

import { lazy, Suspense, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import {
  CheckIcon,
  CopyIcon,
  FacebookIcon,
  ImageIcon,
  TelegramIcon,
  UploadIcon,
  WhatsappIcon,
} from '@/components/icons';
import { SheetHeader } from '@/components/quick-order/SheetDialog';
import { useT } from '@/i18n/provider';
import { cn } from '@/lib/cn';
import { copyText, selectField } from '@/lib/share/clipboard';
import { facebookShareHref, telegramShareHref, urlHost, whatsappShareHref } from '@/lib/share/links';
import type { ShareProductData } from '@/lib/share/product';
import { QrBoundary } from './QrBoundary';

/** QR kodlovchisi bilan — faqat desktopda, oyna ochilganda yuklanadi */
const QrPanel = lazy(() => import('./QrPanel'));

const DESKTOP_QUERY = '(min-width: 900px)';
/** «Nusxalandi» shuncha turadi, keyin tugma asl holiga qaytadi */
export const COPIED_MS = 3000;

/**
 * «Nusxalandi» ekran o'quvchiga alohida e'lon qilinadi: tugma matni jonli hudud emas (aks holda 3 s dan keyin
 * so'ralmagan «Havolani nusxalash» ham o'qilardi). `count` — nechanchi nusxalash: qayta nusxalashda matn ko'rinmas
 * belgiga farq qiladi va yana e'lon qilinadi; tozalanishi e'lon qilinmaydi. `role="status"` emas: sahifadagi
 * bildirishnoma (savat) yagona `status` bo'lib qoladi.
 */
export function CopyStatus({ copied, count }: { copied: boolean; count: number }) {
  const t = useT();
  return (
    <span aria-live="polite" className="sr-only">
      {copied ? `${t('share.copied')}${count % 2 ? '' : '\u00a0'}` : ''}
    </span>
  );
}

export type ShareProduct = ShareProductData;

interface ShareDialogContentProps {
  titleId: string;
  product: ShareProduct;
  /**
   * Sahifadagi «Havolani nusxalash» ishlamadi (brauzer ruxsat bermadi) — oyna havola belgilangan holda ochildi (C)
   */
  copyFailed: boolean;
}

const subscribeMedia = (callback: () => void) => {
  const query = window.matchMedia?.(DESKTOP_QUERY);
  query?.addEventListener('change', callback);
  return () => query?.removeEventListener('change', callback);
};
const isDesktop = () => window.matchMedia?.(DESKTOP_QUERY).matches ?? false;
const subscribeNever = () => () => {};
const canNativeShare = () => typeof navigator !== 'undefined' && typeof navigator.share === 'function';
const onServer = () => false;

/** Mobil plitka: nom ikki qatorga o'tsa ham («Boshqa ilovalar», ruscha) ikonka chetga tegmaydi — zich qator va chekinish */
const tileClass =
  'flex min-h-[76px] flex-col items-center justify-center gap-1.5 rounded-card bg-surface px-1 py-2 text-center text-[13px] leading-4 font-semibold text-ink no-underline transition-colors hover:bg-line-soft hover:text-ink md:h-12 md:min-h-0 md:flex-row md:gap-2.5 md:rounded-btn-sm md:px-4 md:py-0 md:text-sm md:leading-5';
const tileIcon = 'flex size-9 shrink-0 items-center justify-center rounded-full md:size-7';

/**
 * «Ulashish» oynasi ichi (maketlar MobileShare, DesktopShare): havola qanday ko'rinishi, havola va «Nusxalash»,
 * Telegram, WhatsApp; mobilda — tizimning ulashish oynasi («Boshqa ilovalar», brauzer bilsa); desktopda — Facebook
 * va QR-kod (skanerlansa mahsulot ochiladi, PNG yuklab olinadi).
 *
 * - TC4: nusxalanganda tugma yashil «Nusxalandi» (3 soniya), ekran o'quvchi ham aytadi.
 * - C: brauzer buferga yozishga ruxsat bermasa — havola maydonda belgilanadi va izoh chiqadi (mijoz o'zi nusxalaydi).
 * - TC5: Telegram va WhatsApp — yangi oynada (telefonda ilovada), xabarda nom va havola.
 */
export function ShareDialogContent({ titleId, product, copyFailed }: ShareDialogContentProps) {
  const t = useT();
  const inputRef = useRef<HTMLInputElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const [copy, setCopy] = useState<'idle' | 'copied' | 'failed'>(copyFailed ? 'failed' : 'idle');
  const [copies, setCopies] = useState(0);
  const desktop = useSyncExternalStore(subscribeMedia, isDesktop, onServer);
  const nativeShare = useSyncExternalStore(subscribeNever, canNativeShare, onServer);
  const target = { url: product.url, text: product.name };

  useEffect(() => () => window.clearTimeout(timer.current), []);

  // Sahifadagi nusxalash ishlamagan — havola darhol belgilanadi. Keyingi kadrda: bu effekt oyna `showModal()` dan
  // oldin ishlaydi, `showModal()` esa fokusni o'zi birinchi tugmaga (×) qo'yadi
  useEffect(() => {
    const input = inputRef.current;
    if (!copyFailed || !input) return;
    const frame = window.requestAnimationFrame(() => selectField(input));
    return () => window.cancelAnimationFrame(frame);
  }, [copyFailed]);

  const onCopy = async () => {
    window.clearTimeout(timer.current);
    const ok = await copyText(product.url, inputRef.current);
    if (ok) {
      setCopy('copied');
      setCopies((count) => count + 1);
      timer.current = window.setTimeout(() => setCopy('idle'), COPIED_MS);
    } else {
      setCopy('failed');
      if (inputRef.current) selectField(inputRef.current);
    }
  };

  const shareNative = () => {
    // Bekor qilinsa (AbortError) yoki ruxsat bo'lmasa — jim: oynadagi boshqa yo'llar turibdi
    navigator.share?.({ title: product.name, text: product.name, url: product.url }).catch(() => {});
  };

  const copied = copy === 'copied';

  return (
    <div className="flex flex-col gap-3.5 md:gap-[18px]">
      <SheetHeader titleId={titleId} title={t('share.title')} className="md:items-center" />

      <div className="flex flex-col gap-3.5 md:flex-row md:flex-wrap md:items-start md:gap-6">
        <div className="flex min-w-0 flex-col gap-3.5 md:flex-[1_1_380px] md:gap-4">
          <div className="flex flex-col gap-1.5">
            <span className="text-caption text-muted">
              <span className="md:hidden">{t('share.previewMobile')}</span>
              <span className="hidden md:inline">{t('share.previewDesktop')}</span>
            </span>
            <div aria-hidden="true" className="flex flex-col overflow-hidden rounded-card border border-line">
              {product.image ? (
                // eslint-disable-next-line nextjs/no-img-element
                <img
                  src={product.image}
                  alt=""
                  decoding="async"
                  className="h-[150px] w-full bg-placeholder object-cover md:h-[190px]"
                />
              ) : (
                <span className="flex h-[150px] items-center justify-center bg-placeholder text-placeholder-ink md:h-[190px]">
                  <ImageIcon size={36} strokeWidth={1.5} />
                </span>
              )}
              <div className="flex flex-col gap-[3px] border-l-[3px] border-brand px-3 pt-2.5 pb-3 md:px-3.5 md:pt-3 md:pb-3.5">
                <span className="text-xs text-muted md:tracking-[0.04em] md:uppercase">{urlHost(product.url)}</span>
                <span className="text-[15px] leading-5 font-bold break-words md:text-base md:leading-[22px]">
                  {t('share.previewTitle', { name: product.name, price: product.price })}
                </span>
                {product.description && (
                  <span className="line-clamp-2 text-caption leading-[18px] break-words text-ink-2 md:text-sm md:leading-5">
                    {product.description}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* `data-toast-avoid`: bildirishnoma nusxalash qatori va ulashish tugmalarini yopmaydi (ustiga ko'tariladi) */}
          <div data-toast-avoid className="flex flex-col gap-2 md:flex-row md:flex-wrap md:items-end">
            <label className="flex min-w-0 flex-col gap-1.5 text-[13px] font-semibold md:flex-[1_1_260px]">
              <span className="sr-only md:not-sr-only">{t('share.linkLabel')}</span>
              <input
                ref={inputRef}
                type="text"
                readOnly
                value={product.url}
                onFocus={(event) => event.currentTarget.select()}
                className="h-11 w-full min-w-0 truncate rounded-btn-sm border border-transparent bg-surface px-3 font-mono text-[13px] font-normal text-ink-2 outline-none focus:border-brand md:h-12 md:border-field"
              />
            </label>
            <button
              type="button"
              onClick={() => void onCopy()}
              className={cn(
                'flex h-[52px] items-center justify-center gap-2 rounded-btn px-[18px] text-base font-semibold text-white transition-colors md:h-12 md:min-w-[148px] md:rounded-btn-sm md:text-[15px]',
                copied ? 'bg-ok' : 'bg-brand hover:bg-ink',
              )}
            >
              {copied ? (
                <CheckIcon size={20} strokeWidth={2.2} className="shrink-0" />
              ) : (
                <CopyIcon size={20} className="shrink-0" />
              )}
              {copied ? (
                t('share.copied')
              ) : (
                <>
                  <span className="md:hidden">{t('share.copyLink')}</span>
                  <span className="hidden md:inline">{t('share.copy')}</span>
                </>
              )}
            </button>
            <CopyStatus copied={copied} count={copies} />
            {copy === 'failed' && (
              <p role="alert" className="text-caption font-medium text-sale-ink md:basis-full">
                {t('share.copyFailed')}
              </p>
            )}
          </div>

          <div data-toast-avoid className="flex flex-col gap-2">
            <span className="hidden text-[13px] font-semibold md:block">{t('share.send')}</span>
            <div className={cn('grid gap-2 md:flex md:flex-wrap', nativeShare ? 'grid-cols-3' : 'grid-cols-2')}>
              <ShareLink href={telegramShareHref(target)} icon={<TelegramIcon size={18} />} tone="bg-telegram">
                Telegram
              </ShareLink>
              <ShareLink href={whatsappShareHref(target)} icon={<WhatsappIcon size={18} />} tone="bg-whatsapp">
                WhatsApp
              </ShareLink>
              <ShareLink
                href={facebookShareHref(product.url)}
                icon={<FacebookIcon size={16} />}
                tone="bg-facebook"
                className="max-md:hidden"
              >
                Facebook
              </ShareLink>
              {nativeShare && (
                <button type="button" onClick={shareNative} className={cn(tileClass, 'md:hidden')}>
                  <span className={cn(tileIcon, 'bg-white text-ink')}>
                    <UploadIcon size={18} />
                  </span>
                  {t('share.more')}
                </button>
              )}
            </div>
          </div>
        </div>

        {desktop && (
          <QrBoundary>
            <section
              aria-label={t('share.qr')}
              className="hidden min-w-[200px] flex-[0_1_236px] flex-col items-center gap-3 rounded-2xl border border-line-soft bg-qr-panel p-[18px] text-center md:flex"
            >
              <span aria-hidden="true" className="font-display text-base font-bold">
                {t('share.qr')}
              </span>
              <Suspense
                fallback={
                  <span className="size-[186px] animate-shimmer rounded-btn-sm bg-line-soft motion-reduce:animate-none" />
                }
              >
                <QrPanel url={product.url} slug={product.slug} />
              </Suspense>
            </section>
          </QrBoundary>
        )}
      </div>
    </div>
  );
}

interface ShareLinkProps {
  href: string;
  icon: ReactNode;
  /** Ikonka doirasining rangi (messenjer rangi) */
  tone: string;
  className?: string;
  children: ReactNode;
}

/** Messenjer havolasi: mobilda katta kvadrat (ikonka ustida, nom ostida), desktopda — chip */
function ShareLink({ href, icon, tone, className, children }: ShareLinkProps) {
  const t = useT();
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={cn(tileClass, className)}>
      <span className={cn(tileIcon, tone, 'text-white')}>{icon}</span>
      {children}
      <span className="sr-only"> {t('share.newWindow')}</span>
    </a>
  );
}
