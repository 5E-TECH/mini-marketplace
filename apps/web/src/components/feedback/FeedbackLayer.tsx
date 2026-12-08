'use client';

import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useRef } from 'react';
import { useT } from '@/i18n/provider';
import { checkConnection, isOnline, useOnline } from '@/lib/network/online';
import { retryAll } from '@/lib/network/retry';
import { dismissToast, getToastState, pauseToasts, resumeToasts, setKeyboardInput, showToast } from './toast';
import { Toaster } from './Toaster';

export const OFFLINE_TOAST_ID = 'offline';
export const ONLINE_TOAST_ID = 'online';
/** «Qayta urinish» bosilganda «Yuklanmoqda…» kamida shuncha turadi */
const CHECK_MIN_MS = 600;

/** Oddiy bosish (Ctrl/Cmd/Shift/o'rta tugma — yangi oyna yoki tab) */
function isPlainClick(event: MouseEvent) {
  return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}

/**
 * Oflayn paytda bosilgan sayt ichidagi havola: Next sahifani ololmay brauzerning «Internet yo'q» sahifasiga
 * o'tib ketardi (savat formasi va boshqa holat yo'qoladi). Tashqi havolalar (`tel:`, Telegram), yangi oyna va
 * sahifa ichidagi `#` havolalar — tegilmaydi.
 */
export function blockedOfflineLink(event: MouseEvent): boolean {
  if (isOnline() || event.defaultPrevented || !isPlainClick(event)) return false;
  const link = (event.target as Element | null)?.closest?.('a[href]');
  if (!(link instanceof HTMLAnchorElement)) return false;
  if ((link.target && link.target !== '_self') || link.hasAttribute('download')) return false;
  const url = new URL(link.href, window.location.href);
  if (url.origin !== window.location.origin) return false;
  const samePage = url.pathname === window.location.pathname && url.search === window.location.search;
  return !(samePage && url.hash);
}

/**
 * Butun sayt uchun holatlar qatlami (ildiz layout'da, `I18nProvider` ichida):
 * - bildirishnomalar navbati (`Toaster`);
 * - internet uzilsa — «Internet aloqasi yoʻq» va «Qayta urinish» (SiteStates; xato — o'zi yopilmaydi). Qaytsa —
 *   xato bergan so'rovlar qayta yuboriladi (`lib/network/retry`), xabar «Internet aloqasi tiklandi» ga almashadi;
 *   sahifa qayta yuklanmaydi, kiritilgan ma'lumot joyida qoladi;
 * - oflayn paytda sayt ichidagi havola va qidiruv sahifadan chiqarib yubormaydi — xabar qayta o'qiladi;
 * - sahifa yashirin (boshqa tab) turganda bildirishnoma vaqti to'xtaydi;
 * - boshqa sahifaga o'tilganda eski bildirishnomalar yopiladi (oflayn xabaridan tashqari);
 * - klaviatura yoki sichqoncha/barmoq — oxirgisi kuzatiladi (klaviaturadan chaqirilgan harakatli bildirishnoma o'zi
 *   yopilmaydi, `toast.ts`).
 */
export function FeedbackLayer() {
  const t = useT();
  const online = useOnline();
  const pathname = usePathname();
  const shownPath = useRef(pathname);
  /** Lug'at: `router.refresh()` dan keyin yangi obyekt keladi — funksiyalar eng so'nggisini o'qiydi */
  const tRef = useRef(t);
  /** Oflayn xabari ko'rsatilgan: internet qaytganda «tiklandi» deyiladi va qayta urinishlar ishga tushadi */
  const shownOffline = useRef(false);
  const checking = useRef(false);
  /** Oflayn xabaridagi «Qayta urinish» (xabar va tekshiruv bir-birini chaqiradi — ref orqali) */
  const retryConnection = useRef(() => {});

  useEffect(() => {
    tRef.current = t;
  }, [t]);

  const restored = useCallback(() => {
    shownOffline.current = false;
    dismissToast(OFFLINE_TOAST_ID);
    showToast({ id: ONLINE_TOAST_ID, kind: 'success', title: tRef.current('feedback.backOnline') });
    retryAll();
  }, []);

  const offlineToast = useCallback(
    (checkingNow: boolean) =>
      showToast({
        id: OFFLINE_TOAST_ID,
        kind: 'error',
        icon: 'offline',
        title: tRef.current('error.offline'),
        dismissible: false,
        action: {
          label: tRef.current(checkingNow ? 'feedback.checking' : 'common.retry'),
          onClick: () => retryConnection.current(),
        },
        // Tekshiruv paytida faqat tugma matni o'zgaradi — xabar natija kelganda o'qiladi
        silent: checkingNow,
      }),
    [],
  );

  const showOffline = useCallback(() => {
    shownOffline.current = true;
    dismissToast(ONLINE_TOAST_ID);
    offlineToast(false);
  }, [offlineToast]);

  useEffect(() => {
    retryConnection.current = () => {
      if (checking.current) return;
      checking.current = true;
      offlineToast(true);
      // Kamida bir lahza «Yuklanmoqda…» — bosish natijasiz qolgandek ko'rinmasin
      void Promise.all([checkConnection(), new Promise((resolve) => setTimeout(resolve, CHECK_MIN_MS))]).then(
        ([ok]) => {
          checking.current = false;
          // Internet o'zi qaytgan bo'lsa (`online`) — xabar allaqachon almashgan; aloqa hali yo'q — qayta o'qiladi
          if (!shownOffline.current) return;
          if (ok) restored();
          else showOffline();
        },
      );
    };
  }, [offlineToast, restored, showOffline]);

  useEffect(() => {
    if (!online) showOffline();
    else if (shownOffline.current) restored();
  }, [online, showOffline, restored]);

  // Yangi sahifa — oldingisining bildirishnomalari (savat xatosi, «Savatga qoʻshildi») unga ergashmaydi
  useEffect(() => {
    if (shownPath.current === pathname) return;
    shownPath.current = pathname;
    for (const toast of getToastState().toasts) if (toast.id !== OFFLINE_TOAST_ID) dismissToast(toast.id);
  }, [pathname]);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (!blockedOfflineLink(event)) return;
      event.preventDefault();
      event.stopPropagation();
      showOffline();
    };
    const onSubmit = (event: SubmitEvent) => {
      if (isOnline() || !(event.target instanceof HTMLFormElement) || event.target.getAttribute('role') !== 'search')
        return;
      event.preventDefault();
      event.stopPropagation();
      showOffline();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') pauseToasts('hidden');
      else resumeToasts('hidden');
    };
    const onKey = (event: KeyboardEvent) => {
      if (!['Shift', 'Control', 'Alt', 'Meta'].includes(event.key)) setKeyboardInput(true);
    };
    const onPointer = () => setKeyboardInput(false);
    // Sahifa fon tabda ochilgan bo'lishi mumkin — birinchi `visibilitychange` gacha ham vaqt to'xtab tursin
    onVisibility();
    // `window` ning capture bosqichi — React va Next havola ishlovchilaridan oldin
    window.addEventListener('click', onClick, true);
    window.addEventListener('submit', onSubmit, true);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('pointerdown', onPointer, true);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('click', onClick, true);
      window.removeEventListener('submit', onSubmit, true);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('pointerdown', onPointer, true);
      document.removeEventListener('visibilitychange', onVisibility);
      resumeToasts('hidden');
    };
  }, [showOffline]);

  return <Toaster />;
}
