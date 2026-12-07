'use client';

import { useEffect, type RefObject } from 'react';

/** Klaviatura ochilib bo'lishini kutish (iOS/Android animatsiyasi) */
const SETTLE_MS = 150;
/** Maydon va tugma ekran chetiga yopishmasin */
const GAP = 12;

/**
 * Telefonda maydon bosilib klaviatura ochilganda faol maydon ham, «Buyurtma berish» tugmasi ham ko'rinib tursin
 * (FE-08 S): brauzer faqat maydonni ko'rsatadi, tugma klaviatura ostida qolishi mumkin. Ko'rinadigan qism —
 * `visualViewport` (klaviaturasiz qism); ikkalasi sig'sa sahifa tugma ko'rinadigan qilib suriladi, sig'masa —
 * maydon ustuvor (brauzer o'zi ko'rsatgan holat qoladi).
 *
 * Faqat sensorli ekranlarda: desktopda maydonni bosganda sahifa o'z-o'zidan surilmasin.
 */
export function useKeepSubmitVisible(
  formRef: RefObject<HTMLElement | null>,
  submitRef: RefObject<HTMLElement | null>,
): void {
  useEffect(() => {
    const form = formRef.current;
    const viewport = window.visualViewport;
    if (!form || !viewport || !window.matchMedia?.('(pointer: coarse)').matches) return;
    let timer: number | undefined;

    const ensure = () => {
      const field = document.activeElement;
      const submit = submitRef.current;
      if (!submit || !(field instanceof HTMLElement) || !form.contains(field) || field === submit) return;
      if (!field.matches('input, textarea, select')) return;
      const top = viewport.offsetTop + GAP;
      const bottom = viewport.offsetTop + viewport.height - GAP;
      const fieldRect = field.getBoundingClientRect();
      const submitRect = submit.getBoundingClientRect();
      const overflow = submitRect.bottom - bottom;
      // Maydon hali ko'rinmaydi (brauzer o'zi suradi), tugma ko'rinib turibdi yoki ikkalasi sig'maydi — tegilmaydi
      if (fieldRect.top < top || fieldRect.bottom > bottom) return;
      if (overflow <= 0 || submitRect.bottom - fieldRect.top > bottom - top) return;
      window.scrollBy({ top: overflow });
    };
    const schedule = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(ensure, SETTLE_MS);
    };

    form.addEventListener('focusin', schedule);
    viewport.addEventListener('resize', schedule);
    return () => {
      window.clearTimeout(timer);
      form.removeEventListener('focusin', schedule);
      viewport.removeEventListener('resize', schedule);
    };
  }, [formRef, submitRef]);
}
