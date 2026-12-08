import { useEffect, type RefObject } from 'react';

/** Klaviatura ochilib bo'lishini kutish (iOS/Android animatsiyasi) */
const SETTLE_MS = 150;
/** Maydon va tugma ekran chetiga yopishmasin */
const GAP = 12;
/** Klaviatura ochadigan maydonlar (belgilash katagi emas) */
const TEXT_FIELD = 'input:not([type="checkbox"]):not([type="radio"]), textarea';

/**
 * Telefonda maydon bosilib klaviatura ochilganda tugma ham ko'rinib tursin (S: «Klaviatura tugmani yopmaydi»).
 * Brauzer faqat faol maydonni ko'rsatadi; tugma klaviatura ostida qolsa, sahifa shuncha suriladi — maydon ham,
 * tugma ham ko'rinadigan qismga (`visualViewport` — klaviaturasiz qism) sig'sa. Sig'masa maydon ustun.
 *
 * Faqat sensorli ekranda: kompyuterda maydonni bosganda sahifa o'z-o'zidan surilmasin.
 * `container` — element (callback ref orqali): sahifa avval spinner ko'rsatib, forma keyin chiqsa ham ulanadi.
 */
export function useKeepSubmitVisible(container: HTMLElement | null, submitRef: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!container || !viewport || !window.matchMedia('(pointer: coarse)').matches) return;
    let timer: number | undefined;

    const ensure = () => {
      const field = document.activeElement;
      const submit = submitRef.current;
      if (!submit || !(field instanceof HTMLElement) || !container.contains(field)) return;
      if (!field.matches(TEXT_FIELD)) return;
      const top = viewport.offsetTop + GAP;
      const bottom = viewport.offsetTop + viewport.height - GAP;
      const fieldRect = field.getBoundingClientRect();
      const submitRect = submit.getBoundingClientRect();
      // Maydon hali ko'rinmaydi — brauzer o'zi suradi, keyingi `resize` da qayta tekshiriladi
      if (fieldRect.top < top || fieldRect.bottom > bottom) return;
      const overflow = submitRect.bottom - bottom;
      if (overflow > 0 && submitRect.bottom - fieldRect.top <= bottom - top) window.scrollBy({ top: overflow });
    };
    const schedule = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(ensure, SETTLE_MS);
    };

    // Xato matni chiqdi yoki yo'qoldi — tugma pastga surilgan bo'lishi mumkin (fokus o'sha maydonda qoladi)
    const resized = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(schedule);
    resized?.observe(container);
    container.addEventListener('focusin', schedule);
    viewport.addEventListener('resize', schedule);
    return () => {
      window.clearTimeout(timer);
      resized?.disconnect();
      container.removeEventListener('focusin', schedule);
      viewport.removeEventListener('resize', schedule);
    };
  }, [container, submitRef]);
}
