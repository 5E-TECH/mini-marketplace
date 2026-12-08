'use client';

import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useRef } from 'react';
import { useT } from '@/i18n/provider';
import { checkConnection, isOnline, useOnline } from '@/lib/network/online';
import { retryAll } from '@/lib/network/retry';
import { dismissToast, enterPage, pauseToasts, resumeToasts, setKeyboardInput, showToast } from './toast';
import { Toaster } from './Toaster';

export const OFFLINE_TOAST_ID = 'offline';
export const ONLINE_TOAST_ID = 'online';
/** «Qayta urinish» bosilganda «Yuklanmoqda…» kamida shuncha turadi */
const CHECK_MIN_MS = 600;
/** `online` hodisasidan keyin aloqa hali ishlamasa (DNS, Wi-Fi kirish sahifasi) — shuncha vaqtdan keyin yana tekshiriladi */
export const RECHECK_MS = 5000;
/** …ko'pi bilan shuncha marta (keyin — «Qayta urinish» yoki keyingi `online` hodisasi) */
export const RECHECK_LIMIT = 6;
/** Sahifa almashganda yopilmaydigan bildirishnoma: oflayn xabari — internet qaytmaguncha har sahifada */
const KEEP_ON_NAVIGATION: ReadonlySet<string> = new Set([OFFLINE_TOAST_ID]);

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

/** Ochiq `FeedbackLayer` ning oflayn xabari (sahifa xatosidagi «Qayta urinish» aloqa yo'q paytda chaqiradi) */
let offlineNotice: (() => void) | null = null;
/** Ochiq `FeedbackLayer`: aloqa boshqa joyda tasdiqlandi */
let onlineConfirmed: (() => void) | null = null;

/**
 * «Internet aloqasi yoʻq» xabarini (qayta) ko'rsatadi va o'qitadi: mijoz biror narsani qayta urindi, lekin aloqa
 * tekshiruvi (`checkConnection`) o'tmadi. Brauzer «onlayn» desa (server qayta ishga tushyapti, sekin aloqa) —
 * `online` hodisasi kelmaydi: qatlam o'zi bir necha marta qayta tekshiradi, o'tsa — «tiklandi» va qayta urinishlar.
 */
export function showOfflineNotice(): void {
  offlineNotice?.();
}

/**
 * Aloqa tekshiruvi (`checkConnection`) boshqa joyda o'tdi: oflayn xabari ko'rsatilgan bo'lsa — «Internet aloqasi
 * tiklandi» va xato bergan so'rovlar qayta yuboriladi (kutilayotgan tekshiruv natijasi endi hisobga olinmaydi).
 */
export function confirmOnline(): void {
  onlineConfirmed?.();
}

/**
 * Butun sayt uchun holatlar qatlami (ildiz layout'da, `I18nProvider` ichida):
 * - bildirishnomalar navbati (`Toaster`);
 * - internet uzilsa — «Internet aloqasi yoʻq» va «Qayta urinish» (SiteStates; xato — o'zi yopilmaydi). Qaytsa —
 *   avval aloqa tekshiriladi (`/healthz`), o'tsa — xato bergan so'rovlar qayta yuboriladi (`lib/network/retry`),
 *   xabar «Internet aloqasi tiklandi» ga almashadi; sahifa qayta yuklanmaydi, kiritilgan ma'lumot joyida qoladi.
 *   Tekshiruv o'tmasa — xabar qoladi, bir necha marta o'zi qayta tekshiradi (sahifa xatosidagi «Qayta urinish»
 *   tekshiruvi o'tmaganda ham — `showOfflineNotice`; o'tganda — `confirmOnline`);
 * - «Qayta urinish» — har doim `/healthz` so'rovi: brauzer noto'g'ri «oflayn» desa ham (tarmoq ishlaydi) javob
 *   kelsa, sayt keyingi `offline` hodisasigacha onlayn hisoblanadi (`lib/network/online`);
 * - oflayn paytda sayt ichidagi havola va qidiruv sahifadan chiqarib yubormaydi — xabar qayta o'qiladi;
 * - sahifa yashirin (boshqa tab) turganda bildirishnoma vaqti to'xtaydi;
 * - boshqa sahifaga (yoki tilga) o'tilganda eski bildirishnomalar yopiladi (oflayn xabaridan tashqari);
 * - klaviatura yoki sichqoncha/barmoq — oxirgisi kuzatiladi (klaviaturadan chaqirilgan harakatli bildirishnoma o'zi
 *   yopilmaydi, `toast.ts`).
 */
export function FeedbackLayer() {
  const t = useT();
  const online = useOnline();
  const pathname = usePathname();
  /** Lug'at: `router.refresh()` dan keyin yangi obyekt keladi — funksiyalar eng so'nggisini o'qiydi */
  const tRef = useRef(t);
  /** Oflayn xabari ko'rsatilgan: internet qaytganda «tiklandi» deyiladi va qayta urinishlar ishga tushadi */
  const shownOffline = useRef(false);
  /** Aloqa tekshiruvlari: faqat oxirgisining natijasi hisobga olinadi */
  const checkRun = useRef(0);
  /** «Qayta urinish» bosilgan tekshiruv ketyapti (qayta bosish — yangi so'rov emas) */
  const manualCheck = useRef(false);
  /** `online` dan keyingi o'z-o'zidan qayta tekshiruvlar */
  const recheck = useRef<{ count: number; timer?: ReturnType<typeof setTimeout> }>({ count: 0 });
  /** Aloqani tekshiradi (xabar va tekshiruv bir-birini chaqiradi — ref orqali) */
  const verifyRef = useRef<(manual: boolean) => void>(() => {});

  useEffect(() => {
    tRef.current = t;
  }, [t]);

  const stopRecheck = useCallback(() => {
    clearTimeout(recheck.current.timer);
    recheck.current = { count: 0 };
  }, []);

  /** `RECHECK_MS` dan keyin jimgina yana tekshiradi (ketma-ket ko'pi bilan `RECHECK_LIMIT` marta; taymer — bitta) */
  const scheduleRecheck = useCallback(() => {
    clearTimeout(recheck.current.timer);
    if (recheck.current.count >= RECHECK_LIMIT) return;
    recheck.current.count += 1;
    recheck.current.timer = setTimeout(() => verifyRef.current(false), RECHECK_MS);
  }, []);

  const restored = useCallback(() => {
    shownOffline.current = false;
    stopRecheck();
    dismissToast(OFFLINE_TOAST_ID);
    showToast({ id: ONLINE_TOAST_ID, kind: 'success', title: tRef.current('feedback.backOnline') });
    retryAll();
  }, [stopRecheck]);

  const offlineToast = useCallback(
    (checkingNow: boolean, repeat = false) =>
      showToast({
        id: OFFLINE_TOAST_ID,
        kind: 'error',
        icon: 'offline',
        title: tRef.current('error.offline'),
        dismissible: false,
        action: {
          label: tRef.current(checkingNow ? 'feedback.checking' : 'common.retry'),
          onClick: () => verifyRef.current(true),
        },
        // Tekshiruv paytida faqat tugma matni o'zgaradi — xabar natija kelganda o'qiladi
        silent: checkingNow,
        repeat,
      }),
    [],
  );

  /** `repeat` — mijoz o'zi qayta urindi: xabar 1 s ichida takrorlansa ham o'qiladi */
  const showOffline = useCallback(
    (repeat = false) => {
      shownOffline.current = true;
      dismissToast(ONLINE_TOAST_ID);
      offlineToast(false, repeat);
    },
    [offlineToast],
  );

  useEffect(() => {
    /**
     * `manual` — «Qayta urinish» bosildi: «Tekshirilmoqda…», natija (aloqa yo'q bo'lsa ham) o'qiladi. Aks holda
     * (`online` hodisasi) — jimgina; o'tmasa bir necha marta qayta.
     */
    verifyRef.current = (manual) => {
      if (manual && manualCheck.current) return;
      const run = ++checkRun.current;
      clearTimeout(recheck.current.timer);
      const onlineAtStart = isOnline();
      if (manual) {
        manualCheck.current = true;
        offlineToast(true);
      }
      // Kamida bir lahza «Yuklanmoqda…» — bosish natijasiz qolgandek ko'rinmasin
      const pause = manual ? CHECK_MIN_MS : 0;
      void Promise.all([checkConnection(), new Promise((resolve) => setTimeout(resolve, pause))]).then(([ok]) => {
        if (manual) manualCheck.current = false;
        // Eskirgan tekshiruv yoki xabar allaqachon almashgan (internet o'zi qaytdi / yana uzildi)
        if (run !== checkRun.current || !shownOffline.current) return;
        if (ok) {
          restored();
          return;
        }
        if (manual) showOffline(true);
        if (!isOnline()) return;
        // Tekshiruv paytida `online` keldi (natija eski) — darhol; aks holda biroz kutib, bir necha marta
        if (!onlineAtStart) verifyRef.current(false);
        else scheduleRecheck();
      });
    };
  }, [offlineToast, restored, scheduleRecheck, showOffline]);

  useEffect(() => {
    if (!online) {
      // Kutilayotgan tekshiruv natijasi endi eskirgan
      checkRun.current += 1;
      manualCheck.current = false;
      stopRecheck();
      showOffline();
      // `navigator.onLine` true — internet borligi kafolat emas: «tiklandi» va qayta urinishlar tekshiruvdan keyin
      // (aks holda sahifa xatosi qayta yuklanib, brauzerning oflayn sahifasiga tushardi)
    } else if (shownOffline.current && !manualCheck.current) verifyRef.current(false);
  }, [online, showOffline, stopRecheck]);

  useEffect(() => {
    offlineNotice = () => {
      showOffline(true);
      // Brauzer «onlayn» (masalan, server 502 — qayta ishga tushyapti): `online` hodisasi kelmaydi, xabar o'z-o'zidan
      // yopilmasdi — yangi qayta tekshiruvlar seriyasi
      if (!isOnline()) return;
      stopRecheck();
      scheduleRecheck();
    };
    onlineConfirmed = () => {
      if (!shownOffline.current || !isOnline()) return;
      // Kutilayotgan tekshiruv natijasi endi eskirgan
      checkRun.current += 1;
      manualCheck.current = false;
      restored();
    };
    return () => {
      offlineNotice = null;
      onlineConfirmed = null;
      stopRecheck();
    };
  }, [restored, scheduleRecheck, showOffline, stopRecheck]);

  // Yangi sahifa (yoki til — bu qatlam qayta chiziladi, `toast.ts` esa eslab qoladi): eski bildirishnomalar
  // (savat xatosi, «Savatga qoʻshildi») unga ergashmaydi
  useEffect(() => {
    enterPage(pathname, KEEP_ON_NAVIGATION);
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
