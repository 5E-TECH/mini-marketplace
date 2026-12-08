'use client';

import {
  createContext,
  use,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  type ReactNode,
  type RefObject,
} from 'react';
import { CloseIcon } from '@/components/icons';
import { useT } from '@/i18n/provider';
import { cn } from '@/lib/cn';
import { visibleInsets } from '@/lib/quick-order/viewport';

interface SheetDialogProps {
  open: boolean;
  /** Oyna yopildi (×, Esc, fon, telefonning «Orqaga» tugmasi) — `open` ni `false` qiling */
  onClose: () => void;
  /** Sarlavha id si (`aria-labelledby`) */
  labelledBy: string;
  /** Desktop modal kengligi: `md` — 520 px (buyurtma), `lg` — 760 px (ulashish, QR bilan) */
  size?: 'md' | 'lg';
  /** Yopilgach fokus qaytadigan tugma (TC7) */
  returnFocus: RefObject<HTMLElement | null>;
  /** Tarix yozuvidagi belgi nomi (sahifada har oynaniki alohida) */
  historyKey: string;
  /**
   * Oyna ichi. Yopiq oynada ham chizilaveradi (holat saqlanadi: yuborilayotgan buyurtma oyna yopilsa ham tugaydi) —
   * ota komponent birinchi ochilishgacha hech narsa bermaydi (server HTML ida yashirin forma bo'lmasin).
   * Ichidagi tugmalar oynani `useSheetClose()` bilan yopadi.
   */
  children: ReactNode;
}

type HistoryState = Record<string, unknown> | null;
const historyState = () => window.history.state as HistoryState;

const SheetCloseContext = createContext<() => void>(() => {});

/** Ochilgandan keyin shuncha vaqt fonni bosish yopmaydi — ochuvchi tugmani ikki marta bosishning ikkinchisi */
export const OPEN_GUARD_MS = 350;

/** ×, «Bekor qilish» kabi tugmalar uchun: oynani tarixdagi yozuvi bilan birga yopadi */
export function useSheetClose(): () => void {
  return use(SheetCloseContext);
}

/**
 * Mobilda pastdan chiqadigan oyna, desktopda (≥ 900 px) markazdagi modal (FE-09 maketlari: MobileQuickOrder,
 * DesktopQuickOrder, MobileShare, DesktopShare). Brauzerning `<dialog>` + `showModal()`: oyna eng ustki qatlamda,
 * orqadagi sahifa `inert` (Tab oynadan chiqmaydi, ekran o'quvchi faqat oynani o'qiydi).
 *
 * - Yopish (TC7): ×, Esc, qoraytirilgan fonni bosish. Fokus oynani ochgan tugmaga qaytadi.
 * - Telefonning «Orqaga» tugmasi oynani yopadi, sahifani emas (S): ochilganda tarixga shu sahifaning o'zi
 *   qo'shiladi (`historyKey` belgisi bilan), «Orqaga» o'sha yozuvni olib tashlaydi (katalog filtri bilan bir xil usul).
 * - Klaviatura ochilganda oyna ko'rinadigan qismga sig'adi, faol maydon ko'rinib turadi (S, `visibleInsets`).
 * - Orqadagi sahifa surilmaydi (iOS Safari'da ham).
 * - Fonni bosib boshlanib oyna ichida tugagan (yoki aksincha) sichqoncha harakati — matn belgilash — oynani yopmaydi.
 * - Ochuvchi tugmani ikki marta bosish (tegish) oynani ochib-yopib yubormaydi: ikkinchi bosish fonga tushadi, u
 *   e'tiborsiz qoladi (`detail > 1` yoki ochilganidan {@link OPEN_GUARD_MS} o'tmagan).
 */
export function SheetDialog({
  open,
  onClose,
  labelledBy,
  size = 'md',
  returnFocus,
  historyKey,
  children,
}: SheetDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  /** Oyna ichi — o'lchami o'zgarsa (xato matni, ogohlantirish) faol maydon qayta ko'rinadigan joyga suriladi */
  const contentRef = useRef<HTMLDivElement>(null);
  /** Shu ochilishning tarix yozuvi belgisi (eski yoki boshqa oynaniki bilan adashmaslik uchun) */
  const token = useRef<string | null>(null);
  /**
   * Oyna yozuvi hozir tarixning ustida. `history.state` yetarli emas: Next `router.refresh()` da (aksiya tugadi —
   * `RefreshOnExpiry`) yozuvni `replaceState` bilan qayta yozadi va bizning belgi o'chib ketadi, yozuv esa joyida qoladi.
   * Oyna ochiq paytda tarixga boshqa yozuv qo'shilmaydi, ketish faqat `popstate` (yoki o'zimizning `back()`) bilan.
   */
  const pushed = useRef(false);
  /** Oxirgi ochilish vaqti (`Date.now()`) — ikki marta bosishning ikkinchisi fonni bosish deb olinmasin */
  const openedAt = useRef(0);
  /** Sahifa ochilganda eski oyna yozuvi bir marta tekshiriladi (StrictMode effektni ikki marta ishlatadi) */
  const checkedEntry = useRef(false);
  const onCloseRef = useRef(onClose);
  useLayoutEffect(() => {
    onCloseRef.current = onClose;
  });

  const onEntry = useCallback(() => {
    if (!pushed.current || token.current === null) return false;
    // Belgi yo'q — Next yozuvni yangiladi, lekin yozuv o'shaniki; boshqa belgi — boshqa yozuv
    const mark = historyState()?.[historyKey];
    return mark === undefined || mark === token.current;
  }, [historyKey]);

  /** ×, Esc, fon: tarixdagi oyna yozuvi olib tashlanadi (`popstate` oynani yopadi) */
  const requestClose = useCallback(() => {
    if (!onEntry()) {
      dialogRef.current?.close();
      return;
    }
    // `popstate` kelguncha yana bosilsa (Esc, keyin ×) — ikkinchi `back()` sahifadan chiqarib yubormasin
    pushed.current = false;
    window.history.back();
  }, [onEntry]);

  /*
   * Oyna ochiq turganda sahifa qayta yuklangan (tab tashlab yuborilgan, boshqa sahifaga o'tib qaytilgan) — oyna
   * yopiq, lekin tarixda uning yozuvi turibdi: belgisini o'chirish yetmaydi, keyingi «Orqaga» shu sahifada qolardi.
   * Yozuvdan bir qadam orqaga — sahifaning o'z yozuviga (u yerda saqlangan joyiga) qaytiladi, keyingi «Orqaga»
   * sahifadan chiqaradi. Bu yozuv `pushState` niki, ortidagi yozuv har doim shu sahifaning o'zi.
   */
  useEffect(() => {
    if (checkedEntry.current) return;
    checkedEntry.current = true;
    if (historyState()?.[historyKey] !== undefined) window.history.back();
  }, [historyKey]);

  /*
   * Orqadagi sahifa qotiriladi (iOS'da `overflow: hidden` yetmaydi), yopilganda o'sha joyga qaytadi va fokus tugmaga
   * qaytariladi. `useLayoutEffect`: oyna ichidagi havola bilan boshqa sahifaga o'tilganda tozalash Next'ning yangi
   * sahifani tepaga surishidan oldin bajariladi (aks holda yangi sahifa eski joyga surilardi).
   */
  useLayoutEffect(() => {
    if (!open) return;
    const { documentElement: html, body } = document;
    const y = window.scrollY;
    const previousOverflow = html.style.overflow;
    const { position, top, left, right, paddingRight } = body.style;
    // Oddiy (ustma-ust emas) skrollbarli desktop: skrollbar yo'qoladi, sahifa o'sha kenglikdagi chekinish bilan
    // joyida qoladi. Skrollbar o'rnini saqlash (`scrollbar-gutter`) emas — u joy qoraytirilmay oq chiziq bo'lib qolardi
    const scrollbar = window.innerWidth - html.clientWidth;
    html.style.overflow = 'hidden';
    Object.assign(body.style, { position: 'fixed', top: `-${y}px`, left: '0', right: '0' });
    if (scrollbar > 0) body.style.paddingRight = `${scrollbar}px`;
    const trigger = returnFocus.current;
    return () => {
      html.style.overflow = previousOverflow;
      Object.assign(body.style, { position, top, left, right, paddingRight });
      window.scrollTo(0, y);
      if (trigger?.isConnected) trigger.focus({ preventScroll: true });
    };
  }, [open, returnFocus]);

  // Ochish: tarixga yozuv va modal. Yopish (ota komponent `open` ni o'zi o'chirsa) — modal yopiladi
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      token.current = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
      try {
        window.history.pushState({ ...historyState(), [historyKey]: token.current }, '');
        pushed.current = true;
      } catch {
        token.current = null;
      }
      dialog.showModal();
      openedAt.current = Date.now();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open, historyKey]);

  // Esc, yopilish, fonni bosish va «Orqaga»
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const isBackdrop = (target: EventTarget | null) => target === dialog || target === panelRef.current?.parentElement;
    // Bosish ham, qo'yib yuborish ham fonda bo'lsagina yopiladi: ichkarida boshlanib fonda tugagan (yoki aksincha)
    // belgilashda brauzer `click` ni umumiy ota elementga — fonga yuboradi
    let pressedOnBackdrop = false;
    let releasedOnBackdrop = false;
    const onCancel = (event: Event) => {
      // Esc: brauzer o'zi yopmaydi — tarix yozuvi bilan birga yopiladi
      event.preventDefault();
      requestClose();
    };
    const onDialogClose = () => {
      // Oyna tarix qadamisiz yopilgan bo'lsa (masalan, Chrome ketma-ket Esc ni bekor qilishga yo'l qo'ymaydi) —
      // ortiqcha yozuv olib tashlanadi: keyingi «Orqaga» sahifadan chiqaradi
      const stale = onEntry();
      pushed.current = false;
      token.current = null;
      if (stale) window.history.back();
      onCloseRef.current();
    };
    const onPointerDown = (event: PointerEvent) => {
      // Endigina ochildi — bu ochuvchi tugmani ikki marta bosishning (tegishning) ikkinchisi, fonni bosish emas
      pressedOnBackdrop = isBackdrop(event.target) && Date.now() - openedAt.current >= OPEN_GUARD_MS;
      releasedOnBackdrop = false;
    };
    const onPointerUp = (event: PointerEvent) => {
      releasedOnBackdrop = isBackdrop(event.target);
    };
    const onClick = (event: MouseEvent) => {
      // `detail > 1` — ketma-ket bosishning ikkinchisi (sekin ikki marta bosish ham): fon birinchisida yopilgan bo'lardi
      if (event.detail <= 1 && pressedOnBackdrop && releasedOnBackdrop && isBackdrop(event.target)) requestClose();
      pressedOnBackdrop = false;
      releasedOnBackdrop = false;
    };
    const onPopState = () => {
      // Har qanday o'tish oyna yozuvidan ketishdir
      pushed.current = false;
      if (dialog.open) dialog.close();
    };
    dialog.addEventListener('cancel', onCancel);
    dialog.addEventListener('close', onDialogClose);
    dialog.addEventListener('pointerdown', onPointerDown);
    dialog.addEventListener('pointerup', onPointerUp);
    dialog.addEventListener('click', onClick);
    window.addEventListener('popstate', onPopState);
    return () => {
      dialog.removeEventListener('cancel', onCancel);
      dialog.removeEventListener('close', onDialogClose);
      dialog.removeEventListener('pointerdown', onPointerDown);
      dialog.removeEventListener('pointerup', onPointerUp);
      dialog.removeEventListener('click', onClick);
      window.removeEventListener('popstate', onPopState);
    };
  }, [requestClose, onEntry]);

  // Klaviatura: oyna ko'rinadigan qismga sig'adi, faol maydon oyna ichida ko'rinadigan joyga suriladi
  useEffect(() => {
    const dialog = dialogRef.current;
    const panel = panelRef.current;
    const viewport = window.visualViewport ?? null;
    if (!open || !dialog || !panel || !viewport) return;
    const update = () => {
      const insets = visibleInsets(dialog.getBoundingClientRect(), viewport);
      dialog.style.setProperty('--sheet-inset-top', `${insets.top}px`);
      dialog.style.setProperty('--sheet-inset-bottom', `${insets.bottom}px`);
      const field = document.activeElement;
      if (!(field instanceof HTMLElement) || !panel.contains(field) || !field.matches('input, textarea')) return;
      // Maydon va uning ostidagi xato matni (bo'lsa) — 12 px zaxira bilan
      const box = (field.closest('[data-sheet-field]') ?? field).getBoundingClientRect();
      const area = panel.getBoundingClientRect();
      if (box.bottom + 12 > area.bottom) panel.scrollTop += box.bottom + 12 - area.bottom;
      else if (box.top - 12 < area.top) panel.scrollTop -= area.top - (box.top - 12);
    };
    update();
    viewport.addEventListener('resize', update);
    viewport.addEventListener('scroll', update);
    panel.addEventListener('focusin', update);
    // Fokusdagi maydon ostida xato paydo bo'ldi (fokus o'zgarmadi, klaviatura ochiq) — u ham ko'rinadigan joyga suriladi
    const content = contentRef.current;
    const resize = typeof ResizeObserver === 'undefined' || !content ? null : new ResizeObserver(update);
    if (resize && content) resize.observe(content);
    return () => {
      resize?.disconnect();
      viewport.removeEventListener('resize', update);
      viewport.removeEventListener('scroll', update);
      panel.removeEventListener('focusin', update);
      dialog.style.removeProperty('--sheet-inset-top');
      dialog.style.removeProperty('--sheet-inset-bottom');
    };
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={labelledBy}
      className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none overflow-hidden border-0 bg-transparent p-0 text-ink backdrop:bg-ink/55"
    >
      <div className="flex h-full items-end justify-center pt-[calc(var(--sheet-inset-top,0px)+24px)] pb-[var(--sheet-inset-bottom,0px)] md:items-center md:px-6 md:pb-[calc(var(--sheet-inset-bottom,0px)+24px)]">
        <section
          ref={panelRef}
          className={cn(
            'relative flex max-h-full w-full flex-col overflow-y-auto overscroll-contain rounded-t-panel bg-white px-4 pt-2 pb-[calc(24px+env(safe-area-inset-bottom))] shadow-sheet motion-safe:animate-[sheet-in_220ms_ease-out]',
            'md:max-w-full md:rounded-panel md:px-7 md:pt-6 md:pb-7 md:shadow-modal md:motion-safe:animate-none',
            size === 'lg' ? 'md:w-[760px]' : 'md:w-[520px]',
          )}
        >
          <span aria-hidden="true" className="mx-auto mb-2 h-1 w-9 shrink-0 rounded-full bg-field md:hidden" />
          <div ref={contentRef}>
            <SheetCloseContext value={requestClose}>{children}</SheetCloseContext>
          </div>
        </section>
      </div>
    </dialog>
  );
}

interface SheetHeaderProps {
  titleId: string;
  title: ReactNode;
  className?: string;
}

/** Oyna sarlavhasi va × (44 px) */
export function SheetHeader({ titleId, title, className }: SheetHeaderProps) {
  const t = useT();
  const close = useSheetClose();
  return (
    <div className={cn('flex items-start justify-between gap-3', className)}>
      <h2
        id={titleId}
        className="min-w-0 pt-2.5 font-display text-h2 font-extrabold md:pt-0 md:text-2xl md:leading-[30px]"
      >
        {title}
      </h2>
      <button
        type="button"
        onClick={close}
        aria-label={t('common.close')}
        className="-mr-2.5 flex size-11 shrink-0 items-center justify-center rounded-btn-sm text-ink hover:bg-surface md:-mt-2 md:-mr-3"
      >
        <CloseIcon size={22} strokeWidth={1.8} />
      </button>
    </div>
  );
}
