'use client';

import { useEffect, useId, useRef, useState, type RefObject } from 'react';
import { CheckIcon, LinkIcon, QrIcon, ShareIcon, TelegramIcon, WhatsappIcon } from '@/components/icons';
import { SheetDialog } from '@/components/quick-order/SheetDialog';
import { useT } from '@/i18n/provider';
import { cn } from '@/lib/cn';
import { copyText } from '@/lib/share/clipboard';
import { telegramShareHref, whatsappShareHref } from '@/lib/share/links';
import { COPIED_MS, CopyStatus, ShareDialogContent, type ShareProduct } from './ShareDialog';

const chipClass =
  'inline-flex h-10 items-center gap-1.5 rounded-[10px] border border-field bg-white px-3 text-[13px] font-semibold text-ink no-underline transition-colors hover:bg-surface hover:text-ink';

/**
 * Mahsulot sahifasidagi «Ulashish» (FE-09, TZ 4):
 * - mobil (< 900 px) — «Ulashish» tugmasi, pastdan oyna (MobileShare);
 * - desktop — maketdagi qator (DesktopProduct): «Havolani nusxalash» (shu yerning o'zida, «Nusxalandi»), Telegram,
 *   WhatsApp va QR ikonkasi — markazdagi oyna (DesktopShare: ko'rinish, Facebook, QR va yuklab olish). Ustun 523 px:
 *   «Ulashish» yozuvi tugmalar ustida, QR — faqat ikonka (nomi `aria-label` va `title` da), shunda qator ruschada
 *   ham bitta qatorga sig'adi.
 * Brauzer nusxalashga ruxsat bermasa — oyna havola belgilangan holda ochiladi (C). Telegram/WhatsApp — oddiy
 * havolalar (JS yuklanmasa ham ishlaydi).
 */
export function ProductShare({ product }: { product: ShareProduct }) {
  const t = useT();
  const titleId = useId();
  const labelId = useId();
  const mobileRef = useRef<HTMLButtonElement>(null);
  const copyRef = useRef<HTMLButtonElement>(null);
  const qrRef = useRef<HTMLButtonElement>(null);
  /** Oynani ochgan tugma — yopilgach fokus shunga qaytadi */
  const returnFocus = useRef<HTMLElement | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const [open, setOpen] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copies, setCopies] = useState(0);
  const target = { url: product.url, text: product.name };

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const show = (trigger: RefObject<HTMLElement | null>, failed = false) => {
    returnFocus.current = trigger.current;
    setCopyFailed(failed);
    setOpen(true);
  };

  const copyHere = async () => {
    window.clearTimeout(timer.current);
    if (await copyText(product.url)) {
      setCopied(true);
      setCopies((count) => count + 1);
      timer.current = window.setTimeout(() => setCopied(false), COPIED_MS);
    } else {
      setCopied(false);
      show(copyRef, true);
    }
  };

  return (
    <>
      <button
        ref={mobileRef}
        type="button"
        aria-haspopup="dialog"
        onClick={() => show(mobileRef)}
        className="flex min-h-12 items-center justify-center gap-2 rounded-btn-sm bg-surface px-2 text-sm font-semibold text-ink transition-colors hover:bg-line-soft md:hidden"
      >
        <ShareIcon size={18} className="shrink-0" />
        {t('share.open')}
      </button>

      <div role="group" aria-labelledby={labelId} className="hidden flex-wrap items-center gap-2 md:flex">
        <span id={labelId} className="basis-full text-[13px] leading-[18px] font-semibold text-muted">
          {t('share.title')}
        </span>
        <button
          ref={copyRef}
          type="button"
          onClick={() => void copyHere()}
          className={cn(chipClass, copied && 'border-ok text-ok hover:text-ok')}
        >
          {copied ? (
            <CheckIcon size={16} strokeWidth={2.2} className="shrink-0" />
          ) : (
            <LinkIcon size={16} className="shrink-0" />
          )}
          {copied ? t('share.copied') : t('share.copyLink')}
        </button>
        <CopyStatus copied={copied} count={copies} />
        <a href={telegramShareHref(target)} target="_blank" rel="noopener noreferrer" className={chipClass}>
          <TelegramIcon size={16} className="shrink-0" />
          Telegram
          <span className="sr-only"> {t('share.newWindow')}</span>
        </a>
        <a href={whatsappShareHref(target)} target="_blank" rel="noopener noreferrer" className={chipClass}>
          <WhatsappIcon size={16} className="shrink-0" />
          WhatsApp
          <span className="sr-only"> {t('share.newWindow')}</span>
        </a>
        <button
          ref={qrRef}
          type="button"
          aria-haspopup="dialog"
          aria-label={t('share.qr')}
          title={t('share.qr')}
          onClick={() => show(qrRef)}
          className={cn(chipClass, 'w-10 justify-center px-0')}
        >
          <QrIcon size={18} className="shrink-0" />
        </button>
      </div>

      <SheetDialog
        open={open}
        onClose={() => setOpen(false)}
        labelledBy={titleId}
        size="lg"
        returnFocus={returnFocus}
        historyKey="nafisShare"
      >
        {/* Har ochilishda yangi holat (ko'rinish rasmi va QR faqat ochilganda yuklanadi) */}
        {open && <ShareDialogContent titleId={titleId} product={product} copyFailed={copyFailed} />}
      </SheetDialog>
    </>
  );
}
