'use client';

import Link from 'next/link';
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Toast, ToastCloseButton, toastActionClass, ToastRetryButton } from '@/components/ui/Notice';
import { useT } from '@/i18n/provider';
import {
  dismissToast,
  getServerToastState,
  getToastState,
  pauseToasts,
  resumeToasts,
  subscribeToasts,
  type ToastItem,
} from './toast';

/** Bildirishnoma va to'siq (pastki tugma) orasidagi oraliq */
const AVOID_GAP = 12;
/** Ekranning shu qismidan yuqoridagi to'siqlar hisobga olinmaydi (bildirishnoma ekran o'rtasiga chiqib ketmasin) */
const AVOID_ZONE = 0.45;
/** Ekran pastki chetidan oraliq (mobil `bottom-4`) — ochiq klaviatura ustida ham shuncha */
const EDGE_GAP = 16;
/** `attributeFilter`: to'siqning ko'rinishi yoki joyi o'zgaradigan atributlar (sinf, stil, `inert`, panel holati) */
const AVOID_ATTRIBUTES = ['class', 'style', 'inert', 'hidden', 'open', 'data-pinned'];

/** Hamma toastlar — hech bir elementga bog'liq bo'lmagan e'lon hududlari bilan bitta joyda */
export function useToastState() {
  return useSyncExternalStore(subscribeToasts, getToastState, getServerToastState);
}

/**
 * Pastda qotib turadigan tugma/panel (`data-toast-avoid`: suzuvchi Telegram tugmasi, «Savatga qo'shish»,
 * buyurtma sahifasining pastki paneli) bildirishnomalar joyiga tushsa — ularni shu element ustiga ko'taradigan
 * masofa (px). `base` — ko'tarilmagan (asl) joy, `minLift` — kamida (ochiq klaviatura ustiga), `viewportBottom` —
 * ko'rinadigan qismning pastki cheti. Yashirin, ekrandan tashqaridagi va yon tomondagi elementlar hisobga olinmaydi.
 * Zanjir: pastki panel ustiga ko'tarilgan bildirishnoma endi uning tepasidagi suzuvchi tugmaga tegsa — uning ustiga ham.
 */
export function avoidLift(base: DOMRect, minLift: number, viewportBottom: number, root: ParentNode = document) {
  const baseBottom = base.bottom;
  const obstacles: DOMRect[] = [];
  for (const element of root.querySelectorAll<HTMLElement>('[data-toast-avoid]')) {
    if (element.closest('[inert]')) continue;
    const style = getComputedStyle(element);
    if (style.visibility === 'hidden' || style.display === 'none' || Number(style.opacity) === 0) continue;
    const rect = element.getBoundingClientRect();
    if (!rect.width || !rect.height) continue;
    if (rect.right <= base.left || rect.left >= base.right) continue;
    if (rect.top < viewportBottom * AVOID_ZONE) continue;
    obstacles.push(rect);
  }
  let lift = Math.max(0, minLift);
  // Har o'tishda — ko'tarilgan joyda yangi to'siq bormi (to'siqlar soni chekli, har o'tish faqat yuqoriga)
  for (let pass = 0; pass <= obstacles.length; pass++) {
    const bottom = baseBottom - lift;
    const top = bottom - base.height;
    let next = lift;
    for (const rect of obstacles)
      if (rect.top < bottom && rect.bottom > top - AVOID_GAP) next = Math.max(next, baseBottom - rect.top + AVOID_GAP);
    if (next === lift) break;
    lift = next;
  }
  return Math.ceil(lift);
}

function ToastCard({ toast }: { toast: ToastItem }) {
  const t = useT();
  const { action } = toast;
  let actionNode = null;
  if (action && 'href' in action) {
    actionNode = (
      // Bosilgach bildirishnoma o'z ishini qildi — yangi sahifaga ergashib bormaydi
      <Link href={action.href} onClick={() => dismissToast(toast.id)} className={toastActionClass}>
        {action.label}
      </Link>
    );
  } else if (action) {
    actionNode =
      toast.kind === 'error' ? (
        <ToastRetryButton onClick={action.onClick}>{action.label}</ToastRetryButton>
      ) : (
        <button type="button" onClick={action.onClick} className={toastActionClass}>
          {action.label}
        </button>
      );
  }
  return (
    <Toast
      live={false}
      kind={toast.kind}
      icon={toast.icon}
      title={toast.title}
      description={toast.description}
      action={
        (actionNode || toast.dismissible) && (
          <>
            {actionNode}
            {toast.dismissible && (
              <ToastCloseButton
                label={t('common.close')}
                tone={toast.kind === 'error' ? 'error' : 'dark'}
                onClick={() => dismissToast(toast.id)}
              />
            )}
          </>
        )
      }
    />
  );
}

/** Ochiq modal `<dialog>` (mobil menyu, filtr oynasi, rasm oynasi): uning tashqarisi `inert` — ko'rinmaydi va o'qilmaydi */
function topModalDialog(): HTMLDialogElement | null {
  const open = document.querySelectorAll<HTMLDialogElement>('dialog[open]');
  for (let index = open.length - 1; index >= 0; index--) {
    const dialog = open[index]!;
    try {
      if (dialog.matches(':modal')) return dialog;
    } catch {
      // `:modal` ni bilmaydigan brauzer (iOS 15.0–15.5) — ochiq dialog modal deb olinadi
      return dialog;
    }
  }
  return null;
}

/** E'lonlar qayerda o'qiladi: ochiq modal oyna (yoki sahifa — `dialog: null`) va u qachondan beri shu joy */
interface LiveHost {
  dialog: HTMLDialogElement | null;
  /** Shu paytdan keyingi e'lonlar shu joyda chiziladi (epoch ms) */
  since: number;
}

function useModalHost(): LiveHost {
  const [host, setHost] = useState<LiveHost>({ dialog: null, since: 0 });
  useEffect(() => {
    const update = () => {
      const dialog = topModalDialog();
      setHost((previous) => (previous.dialog === dialog ? previous : { dialog, since: Date.now() }));
    };
    update();
    const observer = new MutationObserver(update);
    observer.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['open'] });
    return () => observer.disconnect();
  }, []);
  return host;
}

/**
 * Bildirishnomalar (SiteStates): mobil — pastda, ekran enida (chetlarida 16 px), desktop — o'ng pastda, 400 px.
 * - Qator: yangisi pastda, oralig'i 12 px; bir paytda ≤ 3 ta — ustma-ust tushmaydi.
 * - Ekran o'quvchi: ikki doimiy live region (`status` — muvaffaqiyat, `alert` — xato), har e'lon — yangi tugun.
 *   Kartochkalarning o'zida rol yo'q (ikki marta o'qilmasin); qator — «Bildirishnomalar» nomli hudud.
 * - Modal oyna ochiq bo'lsa (mobil menyu, filtr) — qator va e'lon hududlarining nusxasi oyna ichida: aks holda
 *   ular oyna ostida qolib, `inert` bo'lardi (oflayn xabari ko'rinmas va o'qilmas edi). Ko'tarilish — shu oyna
 *   ichidagi `data-toast-avoid` lardan (oyna pastidagi tugmalar).
 * - Vaqt: sichqoncha ustida yoki fokus ichida turganda to'xtaydi; Esc — fokusdagi bildirishnomani yopadi (ochiq
 *   oynani emas), fokus u kelgan joyga qaytadi.
 * - Harakat: chiqish animatsiyasi faqat `motion-safe` (harakatni kamaytirish yoqilgan bo'lsa — yo'q).
 * - Pastki tugmalarni yopmaydi: `data-toast-avoid` elementlar ustiga ko'tariladi (`--toast-lift`); ochiq klaviatura
 *   ustiga ham.
 */
export function Toaster() {
  const t = useT();
  const { toasts, polite, assertive } = useToastState();
  const live = useModalHost();
  const host = live.dialog;
  const stackRef = useRef<HTMLElement>(null);
  /** Ko'tarilmagan joy (animatsiyasiz): qator `bottom` animatsiyasi paytida ham hisob shundan */
  const baseRef = useRef<HTMLDivElement>(null);

  /*
   * Ko'tarilish: chizilganda, scroll, o'lcham, klaviatura (visualViewport) va to'siq o'zgarganda — suzuvchi tugma
   * yoki pastki panel o'zi (IntersectionObserver, CSS animatsiya) chiqib qolsa ham (atribut va `transitionend`).
   * Yangi to'siq paydo bo'lsa ham (`childList`): bildirishnoma turgan paytda oynada savol, xato yoki tasdiq bloki
   * chiziladi — hech narsa surilmaydi, atribut ham o'zgarmaydi (FE-09). Kadrga bir marta (`requestAnimationFrame`).
   */
  useLayoutEffect(() => {
    const stack = stackRef.current;
    const baseElement = baseRef.current;
    if (!stack || !baseElement || !toasts.length) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const base = baseElement.getBoundingClientRect();
      const height = stack.offsetHeight;
      const rect = { left: base.left, right: base.right, bottom: base.bottom, top: base.bottom - height, height };
      const viewport = window.visualViewport;
      // Klaviatura ochiq: ko'rinadigan qism layout viewport'dan qisqa (kattalashtirilgan sahifada — hisoblanmaydi)
      const visibleBottom =
        viewport && Math.abs(viewport.scale - 1) < 0.01 ? viewport.offsetTop + viewport.height : window.innerHeight;
      const keyboard = Math.max(0, Math.ceil(base.bottom - (visibleBottom - EDGE_GAP)));
      // Modal oyna ochiq — faqat uning ichidagi to'siqlar: orqadagi sahifa `inert` (atributsiz), ko'rinmaydi ham
      const lift = `${avoidLift(rect as DOMRect, keyboard, visibleBottom, host ?? document)}px`;
      if (stack.style.getPropertyValue('--toast-lift') !== lift) stack.style.setProperty('--toast-lift', lift);
    };
    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(update);
    };
    update();
    const observer = new MutationObserver(schedule);
    observer.observe(document.documentElement, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: AVOID_ATTRIBUTES,
    });
    // `capture` — sahifa ham, oyna ichidagi suriladigan qism ham (pastki tugma u bilan siljiydi)
    document.addEventListener('scroll', schedule, { capture: true, passive: true });
    window.addEventListener('resize', schedule);
    window.visualViewport?.addEventListener('resize', schedule);
    window.visualViewport?.addEventListener('scroll', schedule);
    document.addEventListener('transitionend', schedule, true);
    document.addEventListener('animationend', schedule, true);
    return () => {
      window.cancelAnimationFrame(frame);
      observer.disconnect();
      document.removeEventListener('scroll', schedule, true);
      window.removeEventListener('resize', schedule);
      window.visualViewport?.removeEventListener('resize', schedule);
      window.visualViewport?.removeEventListener('scroll', schedule);
      document.removeEventListener('transitionend', schedule, true);
      document.removeEventListener('animationend', schedule, true);
    };
  }, [toasts, host]);

  const hasToasts = toasts.length > 0;
  /**
   * Fokus bildirishnomaga qayerdan kelgan — u yopilsa fokus shu yerga qaytadi (`<body>` ga tushmaydi). Fokus
   * ataylab boshqa joyga o'tsa (yoki sahifa foniga bosilsa) — unutiladi.
   */
  const returnFocus = useRef<HTMLElement | null>(null);
  const hasFocus = useRef(false);

  // Sichqoncha ustida / fokus ichida — vaqt to'xtaydi; Esc — fokusdagi bildirishnoma yopiladi
  useEffect(() => {
    const stack = stackRef.current;
    if (!stack || !hasToasts) return;
    const onEnter = () => pauseToasts('hover');
    const onLeave = () => resumeToasts('hover');
    const onFocusIn = (event: FocusEvent) => {
      if (!hasFocus.current) {
        const from = event.relatedTarget;
        returnFocus.current = from instanceof HTMLElement && !stack.contains(from) ? from : null;
      }
      hasFocus.current = true;
      pauseToasts('focus');
    };
    const onFocusOut = (event: FocusEvent) => {
      const next = event.relatedTarget as Node | null;
      if (stack.contains(next)) return;
      hasFocus.current = false;
      resumeToasts('focus');
      if (next) {
        returnFocus.current = null;
        return;
      }
      // `relatedTarget` yo'q: bildirishnoma o'chirildi (Chromium shu paytda ham `focusout` beradi) — qaytarish kerak;
      // element joyida bo'lsa — sahifa foniga bosildi, qaytarilmaydi
      const left = event.target as Node;
      queueMicrotask(() => {
        if (left.isConnected) returnFocus.current = null;
      });
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      const id = (event.target as Element | null)?.closest<HTMLElement>('[data-toast-id]')?.dataset.toastId;
      const toast = getToastState().toasts.find((item) => item.id === id);
      // Yopib bo'lmaydigan doimiy xabar (oflayn — «Yopish» yo'q, yagona belgi) Esc bilan ham yopilmaydi: Esc odatdagidek
      // (ochiq oynani yopadi)
      if (!id || !toast || (toast.duration === null && !toast.dismissible)) return;
      // Esc faqat bildirishnomani yopadi. Modal oyna (menyu, filtr, buyurtma oynasi) Esc ning standart harakati bilan
      // yopiladi (`cancel`) — `stopPropagation` uni to'xtatmaydi. `cancel` ni shu bosish uchun ham bekor qilamiz
      // (standart harakatni bekor qilishni e'tiborsiz qoldiradigan brauzer uchun); bildirishnoma o'chib, effekt
      // tozalansa ham ishlashi uchun — oynaning o'ziga, bir martalik
      event.preventDefault();
      event.stopPropagation();
      const dialog = stack.closest('dialog');
      if (dialog) {
        const onCancel = (cancel: Event) => {
          cancel.preventDefault();
          cancel.stopImmediatePropagation();
        };
        dialog.addEventListener('cancel', onCancel, { capture: true, once: true });
        setTimeout(() => dialog.removeEventListener('cancel', onCancel, true));
      }
      dismissToast(id);
    };
    stack.addEventListener('pointerenter', onEnter);
    stack.addEventListener('pointerleave', onLeave);
    stack.addEventListener('focusin', onFocusIn);
    stack.addEventListener('focusout', onFocusOut);
    stack.addEventListener('keydown', onKeyDown);
    return () => {
      stack.removeEventListener('pointerenter', onEnter);
      stack.removeEventListener('pointerleave', onLeave);
      stack.removeEventListener('focusin', onFocusIn);
      stack.removeEventListener('focusout', onFocusOut);
      stack.removeEventListener('keydown', onKeyDown);
      // Hudud yo'qoldi (oxirgi bildirishnoma yopildi) yoki oynaga ko'chdi — `pointerleave` kelmaydi
      resumeToasts('hover');
    };
  }, [hasToasts, host]);

  // Fokusdagi bildirishnoma yopildi (Esc, ×, «Qayta urinish» o'tdi) — fokus u kelgan joyga qaytadi
  useLayoutEffect(() => {
    if (stackRef.current?.contains(document.activeElement)) return;
    // `focusout` kelmagan bo'lsa ham (Firefox o'chirilgan elementga bermaydi) — vaqt davom etadi
    if (hasFocus.current) {
      hasFocus.current = false;
      resumeToasts('focus');
    }
    const target = returnFocus.current;
    if (!target) return;
    returnFocus.current = null;
    const active = document.activeElement;
    if ((!active || active === document.body) && target.isConnected) target.focus({ preventScroll: true });
  }, [toasts]);

  const stack: ReactNode = toasts.length > 0 && (
    <>
      <div
        ref={baseRef}
        aria-hidden="true"
        className="pointer-events-none invisible fixed inset-x-4 bottom-[calc(16px+env(safe-area-inset-bottom))] h-0 md:right-8 md:bottom-8 md:left-auto md:w-[400px]"
      />
      <section
        ref={stackRef}
        aria-label={t('feedback.region')}
        className="fixed inset-x-4 bottom-[calc(16px+env(safe-area-inset-bottom)+var(--toast-lift,0px))] z-40 motion-safe:transition-[bottom] motion-safe:duration-150 md:right-8 md:bottom-[calc(32px+var(--toast-lift,0px))] md:left-auto md:w-[400px] print:hidden"
      >
        <ol className="flex flex-col gap-3">
          {toasts.map((toast) => (
            <li key={toast.id} data-toast-id={toast.id} className="motion-safe:animate-[toast-in_200ms_ease-out]">
              <ToastCard toast={toast} />
            </li>
          ))}
        </ol>
      </section>
    </>
  );
  /**
   * E'lon hududlari. Faqat `since` dan keyingi e'lonlar: oyna ochilganda uning ichidagi nusxa bo'sh yaratiladi, oyna
   * yopilganda sahifadagisi bo'sh qaytadi — aks holda yangi (yoki `inert` dan qaytgan) `alert` ichidagi eski xato
   * qayta o'qilardi.
   */
  const regions = (since: number | null) => (
    <>
      {/* `aria-atomic=false`: `status`/`alert` da standart `true` — yangi e'lon bilan oldingilari ham qayta o'qilardi */}
      <div role="status" aria-atomic="false" className="sr-only">
        {since !== null && polite.filter((item) => item.at >= since).map((item) => <p key={item.key}>{item.text}</p>)}
      </div>
      <div role="alert" aria-atomic="false" className="sr-only">
        {since !== null &&
          assertive.filter((item) => item.at >= since).map((item) => <p key={item.key}>{item.text}</p>)}
      </div>
    </>
  );

  return (
    <>
      {host ? stack && createPortal(stack, host) : stack}
      {/* Doimiy hududlar sahifada; modal oyna ochiq paytda ular `inert` (bo'sh) — nusxasi oyna ichida o'qiladi */}
      {regions(host ? null : live.since)}
      {host && createPortal(regions(live.since), host)}
    </>
  );
}
